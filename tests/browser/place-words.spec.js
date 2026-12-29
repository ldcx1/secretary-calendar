// The line for words in the mode "Places". The meaning of the words is tested in tests/test_lines_of_places.py.
import { expect, test } from './fixtures.js'
import { JAN, partsOf, staysOf } from './stays.js'

const line = calendar => calendar.panel.getByLabel('Write where and when')
const add = calendar => calendar.panel.locator('.typed-place').getByRole('button', { name: 'Add' })

test.beforeEach(async ({ calendar }) => {
  await calendar.open()
  await calendar.openPlaces()
})

test('it says which words it does not understand, and then nothing can be added', async ({
  calendar,
  page,
  server,
}) => {
  const before = await staysOf(server)
  await line(calendar).fill('porto 12 to 15 january with a red hat')
  await expect(calendar.panel).toContainText('I do not understand: a red hat')
  await expect(add(calendar)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(line(calendar)).toHaveValue('porto 12 to 15 january with a red hat')
  await line(calendar).fill('porto 12 to 15 january')
  await expect(calendar.panel).toContainText('Porto: 12 to 15 Jan 2027')
  await expect(add(calendar)).toBeVisible()
  expect(await staysOf(server)).toEqual(before)
})

test('"every Monday" is the normal week from now on', async ({ calendar, page, server }) => {
  await line(calendar).fill('porto every monday')
  await expect(calendar.panel).toContainText('Each Mon from 28 December: Porto')
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Each Mon from 28 December: Porto')
  expect(await partsOf(server, '2027-05-03')).toEqual(['00:00 Porto'])
  expect(await partsOf(server, '2027-05-04')).toEqual(['00:00 Home'])
})

test('three weeks from a day, and Enter right after the last letter', async ({ calendar, page, server }) => {
  await line(calendar).focus()
  await page.keyboard.type('porto 3 weeks from 11 january')
  await page.keyboard.press('Enter')
  await calendar.expectMessage('Porto: 11 to 31 Jan 2027')
  await expect(line(calendar)).toHaveCount(0)
  expect((await staysOf(server)).filter(({ first }) => first === `${JAN}11`)).toHaveLength(1)
})

test('a trip that began yesterday is this one, not the one in a year', async ({ calendar }) => {
  await line(calendar).fill('porto 23 december to 2 january')
  await expect(calendar.panel).toContainText('Porto: 23 Dec to 2 Jan 2027')
})
