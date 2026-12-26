import { expect, PHONE, test } from './fixtures.js'

// The page "Numbers", only what the small server of the plugin cannot do: "Discuss" and "Assign" need a Hermes.
// It wants the sample as it is, so it runs before the tests that change it.

async function openNumbers(calendar) {
  await calendar.open()
  await calendar.tab('Numbers')
  await expect(calendar.page.locator('.page.numbers .find h4').first()).toBeVisible({ timeout: 20_000 })
}

function discussAFinding() {
  test('"Discuss" at a finding opens the talk with the finding as the first question', async ({
    backend,
    calendar,
    page,
  }) => {
    const { cards } = await backend.call('GET', '/numbers/page')
    expect(cards).toHaveLength(3)
    await openNumbers(calendar)
    const isTooWide = await page.locator('.page.numbers').evaluate(el => el.scrollWidth > el.clientWidth + 1)
    expect(isTooWide).toBe(false)
    await page
      .locator('.find footer')
      .getByRole('button', { name: /^Discuss/ })
      .first()
      .click()
    const question = calendar.talk.getByRole('textbox')
    await expect(question).toHaveValue(new RegExp(cards[0].from))
    expect(await question.inputValue()).toContain(cards[0].title)
    await calendar.button('Send', { exact: true }).click()
    await expect(calendar.talk.locator('.theirs').first()).toHaveText(/\S/, { timeout: 90_000 })
  })
}

test.describe('on a laptop', discussAFinding)

test.describe('on a phone', () => {
  test.use(PHONE)
  discussAFinding()
})

test('"Make it smaller" opens the choice of an agent for this task', async ({ backend, calendar, page }) => {
  await openNumbers(calendar)
  const smaller = calendar.button('Make it smaller', { exact: true })
  for (let hidden = 0; hidden < 11 && !(await smaller.first().isVisible()); hidden++) {
    const [{ id }] = (await backend.call('GET', '/numbers/page')).cards
    await backend.call('POST', '/numbers/hide', { id })
    await page.reload()
    await openNumbers(calendar)
  }
  await smaller.first().click()
  await expect(calendar.window).toContainText('writer')
  await expect(calendar.window).toContainText('printer')
})
