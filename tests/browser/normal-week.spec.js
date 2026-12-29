// "Always", and the window of the normal week: which week counts now, and which one comes later.
import { dayAfter, expect, FRI, test, TUE } from './fixtures.js'
import { groundOf, JAN, openJanuary, partsOf, sweepDays } from './stays.js'

const MONDAY_LATER = `${JAN}04`

/** From 4 January on, each Monday is at home. Before that it is the studio. */
const homeOnMondays = async server => {
  const { places } = await server.state()
  const home = places.find(({ name }) => name === 'Home').id
  await server.api('PUT', '/places', { place: home, first: MONDAY_LATER, weekdays: [0], always: true })
}
const row = (calendar, day) => calendar.window.locator('.normal').getByRole('button', { name: new RegExp(`^${day}`) })
const choose = async (calendar, day, place) => {
  await row(calendar, day).click()
  await calendar.window.locator('.normal').getByRole('radio', { name: place }).click()
}

test('a sweep over two days, and "Always": only these two days of the week, and the message names them', async ({
  calendar,
  server,
}) => {
  await calendar.open()
  await openJanuary(calendar)
  await calendar.placeToTake('Client').click()
  await sweepDays(calendar, `${JAN}12`, `${JAN}13`)
  await calendar.panel.getByRole('radio', { name: 'Each week' }).click()
  const pressed = calendar.panel
    .getByRole('group', { name: 'On these days of the week' })
    .getByRole('button', { pressed: true })
  await expect(pressed).toHaveText(['Tu', 'We'])
  await calendar.panel.getByRole('button', { name: 'Always' }).click()
  await calendar.expectMessage('Each Tue and Wed from 12 January 2027: Client')
  expect(await partsOf(server, '2027-03-02')).toEqual(['00:00 Client'])
  expect(await partsOf(server, '2027-03-05')).toEqual(['00:00 Home'])
  await calendar.undo()
  await expect(calendar.cell(`${JAN}19`)).not.toHaveClass(/c-orange/)
  expect(await partsOf(server, '2027-03-02')).toEqual(['00:00 Home'])
})

test('a place that is dropped on a Monday has the way to each Monday in its card', async ({ calendar, server }) => {
  await calendar.open()
  await openJanuary(calendar)
  await calendar.pull(await calendar.placeInHand('Home'), await groundOf(calendar, `${JAN}11`))
  await calendar.expectMessage('Home: Mon 11 Jan 2027')
  await calendar.panel.getByRole('radio', { name: 'Each Mon' }).click()
  await calendar.panel.getByRole('button', { name: 'Always' }).click()
  await calendar.expectMessage('Each Mon from 11 January 2027: Home')
  expect(await partsOf(server, '2027-05-03')).toEqual(['00:00 Home'])
  expect(await partsOf(server, MONDAY_LATER)).toEqual(['00:00 Studio'])
})

test('the window says when another week begins. A change of one day leaves this later rule', async ({
  calendar,
  server,
}) => {
  await homeOnMondays(server)
  await calendar.open()
  await calendar.menu('Normal week')
  await expect(calendar.window).toContainText('From 4 January 2027 Monday: Home')
  await expect(row(calendar, 'Monday')).toContainText('Studio')
  await choose(calendar, 'Sunday', 'Porto')
  await calendar.button('Save the week').click()
  await calendar.expectMessage('The normal week is saved, from this week on')
  expect(await partsOf(server, dayAfter(MONDAY_LATER, 7))).toEqual(['00:00 Home'])
  expect(await partsOf(server, dayAfter(MONDAY_LATER, 6))).toEqual(['00:00 Porto'])
})

test('the later week can be shown and changed, and the weeks before it stay', async ({ calendar, server }) => {
  await homeOnMondays(server)
  await calendar.open()
  await calendar.menu('Normal week')
  await calendar.window.getByRole('button', { name: 'Show' }).click()
  await expect(row(calendar, 'Monday')).toContainText('Home')
  await choose(calendar, 'Friday', 'Studio')
  await calendar.button('Save the week').click()
  await calendar.expectMessage('The normal week is saved, from 4 January 2027')
  expect(await partsOf(server, dayAfter(MONDAY_LATER, 11))).toEqual(['00:00 Studio'])
  expect(await partsOf(server, FRI)).toEqual(['00:00 Home'])
})

test('"Always" for a day that has a later rule names the week that it replaces', async ({ calendar, server }) => {
  await homeOnMondays(server)
  await calendar.open()
  await calendar.dayHead('2026-12-21').click()
  await calendar.window.getByRole('radio', { name: 'Each Monday' }).click()
  await calendar.window.getByRole('radio', { name: 'Client' }).click()
  await calendar.save()
  await calendar.expectMessage('Each Mon from 24 December: Client, also instead of the week from 4 January 2027')
  expect(await partsOf(server, dayAfter(MONDAY_LATER, 7))).toEqual(['00:00 Client'])
  await calendar.undo()
  await calendar.expectMessage('Undone')
  expect(await partsOf(server, dayAfter(MONDAY_LATER, 7))).toEqual(['00:00 Home'])
  expect(await partsOf(server, TUE)).toEqual(['00:00 Client'])
})
