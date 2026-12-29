import { expect } from '@playwright/test'
import { middle } from '../browser/calendar.js'
import { dayAfter } from '../browser/server.js'

// Pictures of each view and each main form, from the invented sample: a laptop and a phone, light and dark.
//
//   tests/run.sh pictures                    the calendar alone, and with a false board of agents
//   tests/run.sh pictures -g "week|plan"     only these
//   tests/hermes/run.sh pictures             in the Hermes that runs, and that has the sample
//
// They are in tests/report/pictures, and in the report of Playwright.

const { HERMES, LOOK } = process.env
const { test } = await import(HERMES ? '../hermes/fixtures.js' : '../browser/fixtures.js')
const OUT = `${import.meta.dirname}/../report/pictures`
const LONG = { timeout: 60_000 }

if (LOOK) test.use({ stored: { look: LOOK } })

/** One picture. `steps` is what a person does before it is taken. */
function picture(name, steps = async () => {}, { view, only } = {}) {
  test(name, async ({ calendar, page, today }, testInfo) => {
    test.skip(only === 'laptop' && calendar.phone, 'the phone does not have it')
    await calendar.open()
    if (view) await calendar.view(view)
    await steps(calendar, { page, today })
    const path = `${OUT}/${name}-${testInfo.project.name}.png`
    await page.screenshot({ path, animations: 'disabled' })
    await testInfo.attach(name, { path })
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  })
}

async function goBack(calendar, days) {
  for (let day = 0; day < days; day++) await calendar.button('Back', { exact: true }).click()
  await calendar.settled()
}

async function goForward(calendar, days) {
  for (let day = 0; day < days; day++) await calendar.button('Forward', { exact: true }).click()
  await calendar.settled()
}

/** The day of the sample with the long frame, or with the task that has subtasks. */
const showDay = async (calendar, go, days) => {
  await go(calendar, days)
  await calendar.scrollTo('08:45')
}

const openPanel = async calendar => {
  if (calendar.phone) await calendar.button('Things without a time (S)').click()
}

const openTask = async (calendar, title) => {
  await openPanel(calendar)
  await calendar.waitingInPanel(title).click()
}

const settings = part => calendar => calendar.settings(part)

const chooseList = async (calendar, name) => {
  if (calendar.phone) await calendar.page.locator('.tasks .top select').selectOption({ label: name })
  else
    await calendar.page
      .getByRole('navigation', { name: 'Lists' })
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click()
}

const specialDay = words => async calendar => {
  await calendar.write(words)
  await calendar.window.getByRole('radio', { name: 'Special day' }).click()
}

picture('week')
picture('day', undefined, { view: 'Day' })
picture('days3', undefined, { view: '3 days' })
// The days of the week that was open are there at once, and the others come with the answer of the server.
const wholeMonth = (_, { page }) => expect.poll(() => page.locator('.dc .pn').count()).toBeGreaterThanOrEqual(35)
picture('month', wholeMonth, { view: 'Month' })
picture('year', (calendar, { page }) => expect(page.locator('.year')).toContainText('December'), {
  view: 'Year',
  only: 'laptop',
})
picture('agenda', undefined, { view: 'Agenda' })
picture('days-further', async (calendar, { page }) => {
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await calendar.settled()
})
picture('new-task', calendar => calendar.write('Send the parcel tomorrow'))
picture('new-task-asks', async calendar => {
  await calendar.write('Send the parcel tomorrow')
  await calendar.add()
  await expect(calendar.window.getByRole('listbox').first()).toBeVisible()
})
picture('time-list', async calendar => {
  await calendar.edit('Review the contract')
  await calendar.time.click()
  if (calendar.phone) {
    const minutes = middle(await calendar.window.getByRole('listbox', { name: 'Minute' }).boundingBox())
    await calendar.finger.swipe(minutes, { x: minutes.x, y: minutes.y - 7 * 44 })
  } else await calendar.time.fill('14:37')
})
picture('day-list', async calendar => {
  await calendar.edit('Review the contract')
  await calendar.day.click()
})
picture('length-list', async calendar => {
  await calendar.edit('Review the contract')
  await calendar.length.click()
})
picture('task', calendar => calendar.edit('Review the contract'))
picture('habit-day', (calendar, { today }) => calendar.clickTitle(calendar.frame('Write the novel', today)))
picture('frame-day', calendar => showDay(calendar, goBack, 1), { view: 'Day' })
picture(
  'frame-card',
  async (calendar, { today }) => {
    await showDay(calendar, goBack, 1)
    await calendar.clickTitle(calendar.frame('Job', dayAfter(today, -1)))
  },
  { view: 'Day' },
)
picture('frame-form', async (calendar, { page }) => {
  await calendar.tab('Habits')
  await page.getByText('Job', { exact: true }).click()
})
picture('subtasks', calendar => showDay(calendar, goForward, 2), { view: 'Day' })
picture(
  'subtasks-card',
  async (calendar, { today }) => {
    await showDay(calendar, goForward, 2)
    await calendar.clickTitle(calendar.frame('Renew the balcony', dayAfter(today, 2)))
  },
  { view: 'Day' },
)
picture('side-open', async calendar => {
  await openPanel(calendar)
  await calendar.button('3 subtasks of Prepare the reading').click()
  await calendar.waitingInPanel('Practise with a clock').scrollIntoViewIfNeeded()
})
picture('place-day', calendar => calendar.headOfToday.click())
picture('place-week', calendar => calendar.menu('Places and the normal week'))
const openTheMonthAhead = async calendar => {
  await calendar.openPlaces()
  await goForward(calendar, 1)
}
picture('places-month', openTheMonthAhead, { view: 'Month' })
picture(
  'places-trip',
  async calendar => {
    await openTheMonthAhead(calendar)
    await calendar.bar('Porto').click()
    await expect(calendar.panel.getByLabel('Last day')).toBeVisible()
  },
  { view: 'Month' },
)
picture(
  'places-weeks',
  async (calendar, { page }) => {
    await openTheMonthAhead(calendar)
    await calendar.bar('Studio 11:00').first().click()
    await expect(calendar.panel.getByLabel('Last day')).toBeVisible()
    if (calendar.phone) await calendar.panel.getByText('weeks', { exact: true }).scrollIntoViewIfNeeded()
    await page.mouse.move(0, 0)
  },
  { view: 'Month' },
)
picture('places-day', async (calendar, { today }) => {
  await calendar.openPlaces()
  await calendar.placeToTake('Home').click()
  const day = calendar.phone ? today : dayAfter(today, 1)
  const from = await calendar.slot(day, '11:00')
  if (calendar.phone) {
    await calendar.page.touchscreen.tap(from.x, from.y)
    await expect(calendar.panel).toContainText('Only this day differs')
  } else await calendar.pull(from, { ...from, y: (await calendar.slot(day, '14:00')).y - 6 }, { letGo: false })
})
picture(
  'places-year',
  async (calendar, { page }) => {
    await calendar.openPlaces()
    await calendar.button('Forward', { exact: true }).click()
    await expect(page.locator('.year [data-date="2027-01-08"]')).toHaveClass(/c-/)
  },
  { view: 'Year' },
)
picture('places-words', async calendar => {
  await calendar.openPlaces()
  await calendar.panel.getByRole('textbox', { name: 'Write where and when' }).fill('Home 3 to 17 February')
  await expect(calendar.panel).toContainText('Home: 3 to 17 Feb')
})
picture('special-day', async calendar => {
  await specialDay('Aunt Vera 14 March')(calendar)
  await calendar.window.getByRole('textbox', { name: 'Year of birth' }).fill('1968')
  await expect(calendar.window).toContainText(/turns \d+, in \d+ days/)
})
picture('special-countdown', async calendar => {
  await specialDay('Night train to the north on 16 January')(calendar)
  await calendar.window.getByRole('radio', { name: 'Countdown' }).click()
  await calendar.window.locator('.icons > button').click()
})
picture('special-days', async calendar => {
  await calendar.menu('Special days')
  await expect(calendar.window.locator('.day-cards li').first()).toBeVisible()
})
picture('special-card', async calendar => {
  await calendar.menu('Special days')
  await calendar.window.locator('.day-cards li').nth(2).locator('.open').click()
})
picture('plan', calendar => calendar.button(/^Plan:/).click())
picture('plan-proposal', async calendar => {
  await calendar.button(/^Plan:/).click()
  await calendar.button('Show a proposal').click()
  await expect(calendar.proposal).toBeVisible()
})
picture('tasks', calendar => calendar.tab('Tasks'))
picture('done', async (calendar, { page }) => {
  await calendar.tab('Tasks')
  await chooseList(calendar, 'Done')
  await page.locator('.many-days .open').first().click()
})
picture('list-as-board', async (calendar, { page }) => {
  await calendar.tab('Tasks')
  await chooseList(calendar, 'Atelier')
  await calendar.button('More for this list').click()
  await page.getByRole('menuitem', { name: 'As a board' }).click()
})
picture('list-form', async (calendar, { page }) => {
  await calendar.tab('Tasks')
  await chooseList(calendar, 'Atelier')
  await calendar.button('More for this list').click()
  await page.getByRole('menuitem', { name: 'Change the list' }).click()
})
picture('habits', async (calendar, { page }) => {
  await calendar.tab('Habits')
  await expect(page.getByText('Write the novel').first()).toBeVisible()
})
picture('habit', async calendar => {
  await calendar.tab('Habits')
  await calendar.button('New habit').first().click()
})
picture('focus', calendar => calendar.tab('Focus'))
picture('numbers', async (calendar, { page }) => {
  await calendar.tab('Numbers')
  await expect(page.locator('.find h4').first()).toBeVisible()
})
picture('numbers-maps', async (calendar, { page }) => {
  await calendar.tab('Numbers')
  await page.locator('.closer').evaluate(part => part.scrollIntoView({ block: 'start', behavior: 'instant' }))
})
picture('numbers-week', async (calendar, { page }) => {
  await calendar.tab('Numbers')
  await expect(page.locator('.find h4').first()).toBeVisible()
  await page.getByText('Your week', { exact: true }).click()
  await expect(page.locator('.story .leaf').first()).toBeVisible()
})
picture('settings', calendar => calendar.menu('Settings'))
picture('import', calendar => calendar.menu('Import'))
picture('google', settings('Google copy'))
picture('reminders', settings('Reminders'))
picture('programs', async calendar => {
  await calendar.settings('Programs')
  for (const [name, right] of [
    ['Clock on the wall', 'read'],
    ['Desktop', 'propose'],
  ]) {
    await calendar.window.getByRole('textbox', { name: 'Name', exact: true }).fill(name)
    await calendar.window.getByRole('combobox', { name: 'It can' }).selectOption(right)
    await calendar.button('Make a key').click()
    await calendar.button('Done', { exact: true }).click()
  }
})
picture('programs-key', async calendar => {
  await calendar.settings('Programs')
  await calendar.window.getByRole('textbox', { name: 'Name', exact: true }).fill('Clock on the wall')
  await calendar.button('Make a key').click()
  // The same picture each time.
  await calendar.window.locator('code').evaluate(code => (code.textContent = `cal_${'example-'.repeat(5)}key`))
})
picture('keys', calendar => calendar.menu('Keys'), { only: 'laptop' })

if (HERMES) {
  test.afterEach(async ({ backend }) => {
    await backend.refuseAll()
    await backend.forgetTalk(`item:${(await backend.task('Dentist')).id}`)
  })

  const assignPlan = async calendar => {
    await openTask(calendar, 'Sort the photos of the summer')
    await calendar.button('Assign').click()
    await calendar.window.getByText('Plan', { exact: true }).click()
  }

  const send = async calendar => {
    await calendar.window.locator('footer .main').click()
    await calendar.button('Look', { exact: true }).click(LONG)
    await expect(calendar.proposal).toBeVisible()
  }

  picture('assign', assignPlan)
  picture('agent-proposal', async calendar => {
    await assignPlan(calendar)
    await send(calendar)
  })
  picture('special-ideas', async calendar => {
    await calendar.menu('Special days')
    await calendar.window.locator('.day-cards li').nth(2).locator('.open').click()
    await calendar.button('Assign').click()
    await send(calendar)
  })
  picture('agents-work', calendar => calendar.menu('What the agents do'))
  picture('talk', async calendar => {
    await calendar.edit('Dentist')
    await calendar.button('Discuss').click()
    await calendar.talk.getByRole('textbox').fill('When can I postpone this?')
    await calendar.button('Send', { exact: true }).click()
    await expect(calendar.talk.locator('.offer').last()).toBeVisible(LONG)
    await expect(calendar.talk.locator('.works')).toHaveCount(0, LONG)
  })
}

test.describe('with a board of agents', () => {
  if (!HERMES) test.use({ boards: 'some' })

  const run = (calendar, title) =>
    calendar.grid.locator('.rn .rb').filter({ has: calendar.page.locator('b', { hasText: title }) })
  const openRun = title => calendar => run(calendar, title).first().click()

  picture('board', async calendar => {
    await expect(run(calendar, '6 runs')).toBeVisible()
    await calendar.scrollTo('01:30')
  })
  picture('board-month', (calendar, { page }) => expect(page.locator('.as').first()).toBeAttached(), { view: 'Month' })
  picture('board-result', async calendar => {
    if (calendar.phone) await goBack(calendar, 1)
    await openRun('Compare three printers')(calendar)
  })
  picture('board-runs', openRun('6 runs'), { view: 'Day' })
  picture('board-start', openRun('Copy the photos'), { only: 'laptop' })
  picture('board-waits', async calendar => {
    await openPanel(calendar)
    await calendar.panel.locator('.wait').first().click()
  })
  picture('board-assign', async calendar => {
    await openTask(calendar, 'Sort the photos of the summer')
    await calendar.button('Assign').click()
    await calendar.window.getByText('Do it', { exact: true }).click()
    await calendar.window.getByRole('combobox', { name: 'It starts' }).selectOption('at')
  })
  picture('board-settings', async calendar => {
    await settings('Agents')(calendar)
    await calendar.window.getByRole('heading', { name: 'Boards of the agents' }).scrollIntoViewIfNeeded()
  })
})
