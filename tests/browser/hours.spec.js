import { expect, test, TODAY } from './fixtures.js'

/** How much of a name stands outside the part of the grid that you can see, at its top or its bottom. */
const hiddenPart = (name, scroller) =>
  name.evaluate((el, grid) => {
    const text = document.createRange()
    text.selectNodeContents(el)
    const [words, seen] = [text.getBoundingClientRect(), grid.getBoundingClientRect()]
    return Math.max(0, seen.top - words.top, words.bottom - seen.bottom)
  }, scroller)

const scrollTo = async (calendar, end) => {
  await calendar.scroller.evaluate((el, toEnd) => (el.scrollTop = toEnd ? el.scrollHeight : 0), end === 'last')
  return calendar.scroller.elementHandle()
}

for (const [clock, midnight] of [
  [24, '00:00'],
  [12, /^12\s?am$/i],
]) {
  test(`midnight is complete at the top of the day, with a clock of ${clock} hours @everywhere`, async ({
    calendar,
    server,
  }) => {
    await server.api('PUT', '/settings', { clock })
    await calendar.open()
    const scroller = await scrollTo(calendar, 'first')
    const name = calendar.grid.locator('.sh').getByText(midnight).first()
    await expect(name).toBeVisible()
    expect(await hiddenPart(name, scroller)).toBe(0)
  })
}

for (const [now, end] of [
  ['00:02', 'first'],
  ['23:58', 'last'],
]) {
  test.describe(`at ${now}`, () => {
    test.use({ now: `${TODAY}T${now}` })
    test('the time of now is complete @everywhere', async ({ calendar }) => {
      await calendar.open()
      const scroller = await scrollTo(calendar, end)
      const time = calendar.grid.locator('.nt')
      await expect(time).toHaveText(now)
      expect(await hiddenPart(time, scroller)).toBe(0)
    })
  })
}
