import { ruleWords } from '../../web/src/repeat-words.js'
import { expect, FRI, SAT, SUN, test, TODAY, TUE, WED } from './fixtures.js'

const NEXT = ['2026-12-28', '2027-01-04']

/** A task of each day at 19:15, from Tuesday on. */
async function eachDay(server) {
  await server.add('Water the seeds', { start: `${TUE}T19:15`, minutes: 30, rrule: 'FREQ=DAILY' })
}

const hours = async (server, week) =>
  Object.fromEntries((await server.times('Water the seeds', ...(week ?? []))).map(text => text.split(' ').slice(0, 2)))

test('one day moves, one is done, then "this and all after it", then undo: only the last step goes back', async ({
  calendar,
  page,
  server,
}) => {
  await eachDay(server)
  await calendar.open()
  const seeds = day => calendar.block('Water the seeds', { day })

  await calendar.pullTo(seeds(FRI), FRI, '15:15')
  await calendar.button('Only this day').click()
  await calendar.expectMessage('Fri 25 Dec, 15:15')
  await seeds(WED).getByRole('button', { name: 'Done: Water the seeds' }).click()
  await expect(seeds(WED)).toHaveAccessibleName(/done/)
  const before = await server.blocks('Water the seeds')

  await calendar.edit('Water the seeds', { day: SAT })
  await calendar.time.fill('16')
  await page.keyboard.press('Enter')
  await calendar.button('This day and all after it').click()
  await calendar.expectMessage('Saved: Water the seeds')
  expect(await hours(server)).toEqual({
    [TUE]: '19:15',
    [WED]: '19:15',
    [TODAY]: '19:15',
    [FRI]: '15:15',
    [SAT]: '16:00',
    [SUN]: '16:00',
  })
  expect(new Set(Object.values(await hours(server, NEXT)))).toEqual(new Set(['16:00']))
  await expect(seeds(WED)).toHaveAccessibleName(/done/)
  await expect(seeds(FRI)).toHaveAccessibleName(/15:15 to 15:45/)

  await page.keyboard.press('Control+z')
  await calendar.expectMessage('Undone')
  await expect(seeds(SAT)).toHaveAccessibleName(/19:15 to 19:45/)
  expect(await server.blocks('Water the seeds')).toEqual(before)
  expect(new Set(Object.values(await hours(server, NEXT)))).toEqual(new Set(['19:15']))
})

test('"This day and all after it" also takes the day that you moved before', async ({ calendar, page, server }) => {
  await eachDay(server)
  await calendar.open()
  await calendar.pullTo(calendar.block('Water the seeds', { day: SUN }), SUN, '15:15')
  await calendar.button('Only this day').click()
  await calendar.expectMessage('Sun 27 Dec, 15:15')
  await calendar.edit('Water the seeds', { day: SAT })
  await calendar.title.fill('Water the young plants')
  await page.keyboard.press('Enter')
  await calendar.button('This day and all after it').click()
  await calendar.expectMessage('Saved: Water the young plants')
  await expect(calendar.block('Water the young plants', { day: SUN })).toBeVisible()
  await expect(calendar.block('Water the seeds', { day: SUN })).toHaveCount(0)
  await expect(calendar.block('Water the seeds')).toHaveCount(4)
})

async function remove(calendar, day, answer) {
  await calendar.edit('Water the seeds', { day })
  await calendar.button('More for this task').click()
  await calendar.page.getByRole('menuitem', { name: 'Remove' }).click()
  await calendar.button(answer).click()
  await calendar.expectMessage('Removed: Water the seeds')
  await expect(calendar.block('Water the seeds', { day })).toHaveCount(0)
}

test('remove one day, then all after another day: the days before stay', async ({ calendar, page, server }) => {
  await eachDay(server)
  await calendar.open()
  await remove(calendar, TODAY, 'Only this day')
  await remove(calendar, SAT, 'This day and all after it')
  expect(Object.keys(await hours(server))).toEqual([TUE, WED, FRI])
  expect(await hours(server, NEXT)).toEqual({})
  await page.keyboard.press('Control+z')
  await expect(calendar.block('Water the seeds', { day: SAT })).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(calendar.block('Water the seeds', { day: TODAY })).toBeVisible()
  expect(Object.keys(await hours(server))).toEqual([TUE, WED, TODAY, FRI, SAT, SUN])
})

test('"This day and all after it" on the first day removes the task: it is in the bin', async ({
  calendar,
  page,
  server,
}) => {
  await eachDay(server)
  await calendar.open()
  await remove(calendar, TUE, 'This day and all after it')
  await expect(calendar.block('Water the seeds')).toHaveCount(0)
  const { items } = await server.api('GET', '/bin')
  expect(items.map(item => item.title)).toEqual(['Water the seeds'])
  await page.keyboard.press('Control+z')
  await expect(calendar.seen(calendar.block('Water the seeds'))).toHaveCount(6)
})

test('a rule of your own: every two weeks on two days, until a day', async ({ calendar, server }) => {
  await server.add('Water the seeds', { start: `${TODAY}T19:15`, minutes: 30 })
  await calendar.open()
  await calendar.scrollTo('15:00')
  await calendar.edit('Water the seeds')
  await calendar.window.getByRole('combobox', { name: 'Repeat' }).selectOption({ label: 'Other…' })
  await calendar.window.getByRole('spinbutton', { name: 'Every' }).fill('2')
  await calendar.window.getByRole('button', { name: 'Saturday' }).click()
  await calendar.window.getByLabel('until').fill('2027-01-09')
  await calendar.save()
  await calendar.expectClosed()
  const days = (await server.blocks('Water the seeds', '2026-12-21', '2027-02-01')).map(({ start }) =>
    start.slice(0, 10),
  )
  expect(days).toEqual([TODAY, SAT, '2027-01-07', '2027-01-09'])

  await calendar.edit('Water the seeds', { day: SAT })
  const repeat = calendar.window.getByRole('combobox', { name: 'Repeat' })
  await expect(repeat.locator('option:checked')).toHaveText(/^Every 2 weeks on Thursday, Saturday, until 9 Jan/)
})

test('empty the number of a rule with the keyboard and write another one', async ({ calendar, page, server }) => {
  const rrule = 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH'
  const id = await server.add('Water the seeds', { start: `${TODAY}T19:15`, minutes: 30, rrule })
  await calendar.open()
  await calendar.scrollTo('15:00')
  await calendar.edit('Water the seeds')
  await calendar.window.getByRole('combobox', { name: 'Repeat' }).selectOption({ label: 'Other…' })
  await calendar.window.getByRole('spinbutton', { name: 'Every' }).focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('3')
  await calendar.save()
  await calendar.expectClosed()
  expect((await server.item(id)).rrule).toBe('FREQ=WEEKLY;INTERVAL=3;BYDAY=TH')
})

test('a rule in words, also one that only an import makes', () => {
  const words = {
    'FREQ=DAILY': 'Every day',
    'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR': 'Every weekday',
    'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,SA;COUNT=6': 'Every 2 weeks on Mon, Wed, Sat, 6 times',
    'FREQ=DAILY;COUNT=1': 'Every day, one time',
    'FREQ=DAILY;UNTIL=20280109T215959Z': 'Every day, until 9 Jan 2028',
    'FREQ=MONTHLY;BYDAY=2TU': 'Every month on the second Tuesday',
    'FREQ=MONTHLY;BYDAY=-1MO': 'Every month on the last Monday',
    'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1': 'Every month on the last weekday',
    'FREQ=MONTHLY;BYDAY=TU,TH;BYSETPOS=1,-1': 'Every month on the first and the last of Tuesday, Thursday',
    'FREQ=MONTHLY;BYMONTHDAY=1,-1': 'Every month on day 1, the last day',
    'FREQ=MONTHLY;BYMONTHDAY=-15': 'Every month on the 15th last day',
    'FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU': 'Every year on the last Sunday in October',
  }
  for (const [rule, text] of Object.entries(words)) expect(ruleWords(rule)).toBe(text)
})
