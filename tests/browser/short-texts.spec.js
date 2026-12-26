import { expect, test } from './fixtures.js'

// The texts that explain something. Many readers learned English later: CONTRIBUTING.md.
const MOST_WORDS = 20
const MOST_SENTENCES = 3

test.use({ host: 'examples.small_host' })

const longTexts = ({ mostWords, mostSentences }) =>
  [...document.querySelectorAll('.wd :is(p, small, .explain li)')]
    .map(part => part.innerText.trim())
    .filter(text => {
      const sentences = text.split(/(?<=[.?!:])\s+/)
      const isLong = sentence => sentence.split(/\s+/).length > mostWords
      return sentences.length > mostSentences || sentences.some(isLong)
    })

const expectShort = async (page, where) => {
  await expect(page.getByText('One moment…')).toHaveCount(0)
  const most = { mostWords: MOST_WORDS, mostSentences: MOST_SENTENCES }
  expect(await page.evaluate(longTexts, most), where).toEqual([])
}

test('the settings', async ({ calendar, page, server }) => {
  await server.api('PUT', '/settings', { google: { on: true, back: true } })
  await calendar.open()
  await calendar.menu('Settings')
  const parts = calendar.window.getByRole('navigation').getByRole('button')
  expect(await parts.count()).toBeGreaterThan(5)
  for (const part of await parts.all()) {
    await part.click()
    await expectShort(page, await part.innerText())
  }

  await parts.filter({ hasText: 'Programs' }).click()
  const right = calendar.window.getByRole('combobox', { name: 'It can' })
  for (const choice of ['read', 'propose', 'write']) {
    await right.selectOption(choice)
    await expectShort(page, `a key with "${choice}"`)
  }
})

test('the rules of the numbers and of the plan', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Numbers')
  await page.getByText('How this counts').click()
  await expect(page.getByRole('heading', { name: 'How your time counts' })).toBeVisible()
  await expectShort(page, 'the numbers')

  await calendar.tab('Calendar')
  await calendar.button(/^Plan:/).click()
  await calendar.window.getByText('How it decides').click()
  await expect(calendar.window.getByRole('heading', { name: 'What comes first' })).toBeVisible()
  await expectShort(page, 'the plan')
})

test('a habit, the places, the special days, an agent and its talk', async ({ calendar, page }) => {
  await calendar.open()
  await calendar.tab('Habits')
  await calendar.button('New habit').click()
  await calendar.turn(/^Other things may be inside/)
  await expect(calendar.window).toContainText('No list is chosen')
  await expectShort(page, 'a new habit')
  await calendar.throwAway()

  await calendar.tab('Calendar')
  for (const item of ['Places and the normal week', 'Special days', 'What the agents do']) {
    await calendar.menu(item)
    await expect(calendar.window).toBeVisible()
    await expectShort(page, item)
    await calendar.closeWindow()
  }

  await calendar.edit('Review the contract')
  await calendar.button('Assign').click()
  await expectShort(page, 'assign')
  await calendar.closeWindow()
  await calendar.edit('Review the contract')
  await calendar.button('Discuss').click()
  await expectShort(page, 'a talk')
})

test('a long sentence and a long paragraph are found', async ({ calendar, page }) => {
  await calendar.open()
  const add = text =>
    page.evaluate(words => {
      const part = document.createElement('p')
      part.textContent = words
      document.querySelector('.wd').append(part)
    }, text)
  await add('a '.repeat(MOST_WORDS + 1))
  await add('One. Two. Three. Four.')
  const most = { mostWords: MOST_WORDS, mostSentences: MOST_SENTENCES }
  expect(await page.evaluate(longTexts, most)).toHaveLength(2)
})
