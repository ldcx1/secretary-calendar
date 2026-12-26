import { dayAfter } from '../browser/server.js'
import { expect, test } from './fixtures.js'

// "Discuss" from all other places: the week, a special day, a day of a habit, a habit, a proposal.

const words = (day, options = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(day)).replace(',', '')

async function firstQuestionIsAnswered(calendar) {
  await calendar.talk.locator('.chip').first().click()
  await expect(calendar.talk.locator('.theirs').last()).toBeVisible({ timeout: 60_000 })
  await expect(calendar.talk.locator('.works')).toHaveCount(0, { timeout: 60_000 })
  await expect(calendar.talk.locator('.trouble')).toHaveCount(0)
}

test.beforeEach(async ({ backend, calendar }) => {
  await backend.refuseAll()
  await calendar.open()
})

test('the week', async ({ backend, calendar, today }) => {
  const [monday, sunday] = [dayAfter(today, -3), dayAfter(today, 3)]
  await backend.forgetTalk(`week:${monday}`)
  await calendar.button(/^Plan:/).click()
  await calendar.button('Discuss the week').click()
  await expect(calendar.talk.locator('header')).toContainText(`The week. ${words(monday)} to ${words(sunday)}`)
  await firstQuestionIsAnswered(calendar)
})

test('two weeks have two talks', async ({ backend, calendar, today }) => {
  const weeks = [dayAfter(today, 4), dayAfter(today, 11)]
  for (const monday of weeks) await backend.forgetTalk(`week:${monday}`)
  for (const monday of weeks) {
    await calendar.button('Forward').click()
    await calendar.button(/^Plan:/).click()
    await calendar.button('Discuss the week').click()
    await expect(calendar.talk.locator('header')).toContainText(`The week. ${words(monday)}`)
    await firstQuestionIsAnswered(calendar)
    await expect(calendar.talk.locator('.mine')).toHaveCount(1)
    await calendar.button('Close. The talk stays').click()
  }
})

test('a special day', async ({ backend, calendar, today }) => {
  await backend.forgetTalk(`item:${(await backend.task('Mira')).id}`)
  await calendar.edit('Mira')
  await calendar.button('Discuss').click()
  await expect(calendar.talk.locator('header')).toContainText(`Mira. ${words(dayAfter(today, 2))}`)
  await firstQuestionIsAnswered(calendar)
})

test('a habit, and one day of a habit', async ({ backend, calendar, today }) => {
  const { habits } = await backend.call('GET', '/start')
  for (const { id } of habits) await backend.forgetTalk(`habit:${id}`)
  await calendar.scrollTo('07:00')
  await calendar.frame('Write the novel', dayAfter(today)).locator('.tt').click()
  await calendar.button('Discuss').click()
  await expect(calendar.talk.locator('header')).toContainText(`Write the novel. ${words(dayAfter(today))}`)
  await firstQuestionIsAnswered(calendar)

  await calendar.tab('Habits')
  await calendar.button('Discuss Run').click()
  await expect(calendar.talk.locator('header')).toContainText('Run')
  await firstQuestionIsAnswered(calendar)
})

test('a proposal of "Plan": the next one of the talk replaces it', async ({ backend, calendar }) => {
  await calendar.button(/^Plan:/).click()
  await calendar.button('Show a proposal').click()
  await expect(calendar.proposal).toBeVisible()
  for (const button of await calendar.proposal.locator('footer button').all()) {
    await expect(button).toBeInViewport({ ratio: 1 })
  }
  const [{ id }] = await backend.proposals()
  await calendar.proposal.getByRole('button', { name: 'Discuss' }).click()
  const offer = calendar.talk.locator('.offer')
  await expect(offer, 'four lines, and how many there are').toContainText(/And \d+ more\. Details shows all of it/)
  await expect(offer.locator('.main'), 'no yes to what you do not see').toHaveText('Details')
  await calendar.talk.getByRole('button', { name: 'Not so early' }).click()
  await expect(offer).toBeVisible({ timeout: 60_000 })
  const now = await backend.proposals()
  expect(now).toHaveLength(1)
  expect(now[0].id).not.toBe(id)
  expect(now[0].scope.talk).toMatch(/^proposal:/)
  await backend.refuseAll()
})
