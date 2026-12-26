import { measureContrast } from './contrast-in-page.js'
import { expect, test } from './fixtures.js'

const colors = ['red', 'orange', 'amber', 'green', 'teal', 'cyan', 'blue', 'violet', 'pink', 'gray']
const tooLow = lines => lines.filter(([, value, least]) => !(value >= least)).map(line => line.join(' '))

for (const colorScheme of ['light', 'dark']) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme })

    for (const look of ['site', 'theme']) {
      test(`all text and all signs can be read, in the look "${look}"`, async ({ calendar, page }) => {
        await calendar.open()
        const lines = await page.evaluate(measureContrast, { colors, look })
        expect(lines.length).toBeGreaterThan(1200)
        expect(tooLow(lines)).toEqual([])
      })
    }
  })
}

test('the measurement finds a colour that is too pale', async ({ calendar, page }) => {
  await calendar.open()
  await page.addStyleTag({
    content: '.fcbox .pn b { color: color-mix(in srgb, var(--ink) 35%, var(--paper)) !important }',
  })
  const lines = await page.evaluate(measureContrast, { colors, look: 'site' })
  expect(tooLow(lines).filter(line => line.includes('place in the head'))).toHaveLength(colors.length)
})
