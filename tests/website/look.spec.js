import { expect, test } from './fixtures.js'

// The button for light and dark: website/look/switch.js.

test.use({ colorScheme: 'dark' })

const lightness = locator =>
  locator.evaluate(element => {
    const brush = document.createElement('canvas').getContext('2d')
    brush.fillStyle = getComputedStyle(element).backgroundColor
    brush.fillRect(0, 0, 1, 1)
    const [red, green, blue] = brush.getImageData(0, 0, 1, 1).data
    return red + green + blue > 382 ? 'light' : 'dark'
  })
const lightnessOfPage = page => lightness(page.locator('html'))
const picture = page => page.locator('.week img').evaluate(image => image.currentSrc.split('/').pop())
const lightButton = page => page.getByRole('button', { name: 'Switch to light' })
const darkButton = page => page.getByRole('button', { name: 'Switch to dark' })

test(
  'the page changes with its pictures, and the demo has the same look',
  { tag: '@everywhere' },
  async ({ demo, page }) => {
    await page.goto('')
    expect(await lightnessOfPage(page)).toBe('dark')
    await lightButton(page).click()
    expect(await lightnessOfPage(page)).toBe('light')
    await expect.poll(() => picture(page)).toMatch(/-light\.avif$/)

    await page.getByRole('link', { name: 'Take it for a spin' }).first().click()
    await demo.started()
    const calendar = page.locator('.wd').first()
    expect(await lightness(calendar)).toBe('light')
    const button = darkButton(page)
    expect((await button.boundingBox()).width).toBeGreaterThanOrEqual(44)
    await button.click()
    expect(await lightness(calendar)).toBe('dark')

    await page.getByRole('link', { name: 'Back to the website' }).click()
    await expect(lightButton(page)).toBeVisible()
    expect(await lightnessOfPage(page)).toBe('dark')
    expect(await picture(page)).toMatch(/-dark\.avif$/)
  },
)

test('it follows the computer until somebody presses the button, and forgets it with the tab', async ({
  context,
  page,
}) => {
  await page.goto('')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(darkButton(page)).toBeVisible()
  expect(await lightnessOfPage(page)).toBe('light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await lightButton(page).click()
  await page.reload()
  await expect(darkButton(page)).toBeVisible()

  const other = await context.newPage()
  await other.goto('')
  await expect(lightButton(other)).toBeVisible()
})

test('a browser that keeps nothing can change the look too', async ({ page }) => {
  await page.addInitScript(() => {
    const refuse = () => {
      throw new DOMException('no', 'SecurityError')
    }
    Object.defineProperty(window, 'sessionStorage', { get: refuse })
  })
  await page.goto('')
  await lightButton(page).click()
  expect(await lightnessOfPage(page)).toBe('light')
})
