import path from 'node:path'
import { expect, test } from './fixtures.js'

test('look at a file first, then import it', async ({ calendar, page, server }) => {
  const count = async () => (await server.tasks({ state: 'all' })).length
  const before = await count()
  await calendar.open()
  await calendar.menu('Import')
  await page.getByLabel('File').setInputFiles(path.join(import.meta.dirname, '../data/sample-backup.csv'))
  await expect(calendar.window).toContainText('In this file')
  await expect(calendar.window.locator('details')).toContainText('tasks are not clear')
  await expect(calendar.window.locator('details')).toContainText('Moon garden: this calendar does not repeat lunar')
  expect(await count(), 'a look changes nothing').toBe(before)
  await calendar.window.locator('.found .main').click()
  await expect(calendar.window).toContainText('Already in the calendar: ')
  expect(await count()).toBeGreaterThan(before)
})

test('a file with odd dates: a far day has its year, and all that is not clear has a number', async ({
  calendar,
  page,
}) => {
  const event = (n, start) => `BEGIN:VEVENT\nUID:${n}\nSUMMARY:Thing ${n}\nDTSTART:${start}\nEND:VEVENT`
  const tooFar = Array.from({ length: 40 }, (_, n) => event(n, '99980101T100000'))
  const events = [event('far', '20361224T100000'), ...tooFar]
  const text = `BEGIN:VCALENDAR\nVERSION:2.0\n${events.join('\n')}\nEND:VCALENDAR\n`
  await calendar.open()
  await calendar.menu('Import')
  const file = { name: 'odd.ics', mimeType: 'text/calendar', buffer: Buffer.from(text) }
  await page.getByLabel('File').setInputFiles(file)
  await expect(calendar.window).toContainText('Wed 24 Dec 2036, 10:00')
  await expect(calendar.window.locator('details')).toContainText('40 tasks are not clear')
  await expect(calendar.window.locator('details')).toContainText('And 10 more')
})
