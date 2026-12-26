import { gzipSync } from 'node:zlib'
import { expect, test } from './fixtures.js'

// The first page and the page "not found".

const KB = 1000
const PICTURES = 5

/** A person who reads the page to its end: each picture loads only when it comes near. */
async function readAll(page) {
  for (const picture of await page.locator('.picture img').all()) {
    await picture.scrollIntoViewIfNeeded()
    await expect(picture).toHaveJSProperty('complete', true, { timeout: 15_000 })
  }
}

const picturesOf = page =>
  page.evaluate(() =>
    [...document.querySelectorAll('.picture img')].map(image => ({
      name: image.currentSrc.split('/').pop(),
      isThere: image.naturalWidth > 0,
    })),
  )

test('it says what it is', { tag: '@everywhere' }, async ({ page }) => {
  await page.goto('')
  await expect(page).toHaveTitle('Secretary Calendar')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^You were going to write a novel/)
  await expect(page.getByRole('link', { name: 'Take it for a spin' }).first()).toBeInViewport()
})

test.describe('without a script', () => {
  test.use({ javaScriptEnabled: false })

  test('all is there but the button for light and dark', async ({ page }) => {
    await page.goto('')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('img', { name: 'A week' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Take it for a spin' }).first()).toBeVisible()
    await expect(page.getByRole('button')).toHaveCount(0)
  })
})

test('each link leads somewhere', async ({ page, request, site }) => {
  await page.goto('')
  const targets = await page.locator('a').evaluateAll(links => links.map(link => link.href))
  const own = [...new Set(targets)].filter(target => target.startsWith(site.home))
  expect(own.length).toBeGreaterThan(2)
  for (const target of own) {
    expect((await request.get(target)).status(), target).toBe(200)
    const { hash } = new URL(target)
    if (hash) await expect(page.locator(hash)).toHaveCount(1)
  }
  const outside = targets.filter(target => !target.startsWith(site.home))
  expect(outside.every(target => target.startsWith('https://'))).toBe(true)
})

for (const colorScheme of ['light', 'dark']) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme })

    test('it loads its own pictures, and all of it is small', { tag: '@everywhere' }, async ({ page, isMobile }) => {
      const answers = []
      page.on('response', answer => answers.push(answer))
      await page.goto('')
      await readAll(page)

      const pictures = await picturesOf(page)
      const ending = `${isMobile ? '-phone' : ''}-${colorScheme}.avif`
      expect(pictures).toHaveLength(PICTURES)
      expect(pictures.filter(({ name, isThere }) => !isThere || !name.endsWith(ending))).toEqual([])
      expect(pictures.some(({ name }) => !isMobile && name.includes('phone'))).toBe(false)

      const bodies = await Promise.all(answers.map(answer => answer.body()))
      const size = bodies.reduce((sum, body) => sum + Math.min(body.length, gzipSync(body).length), 0)
      expect(size).toBeLessThan(300 * KB)
      expect(answers.filter(answer => answer.url().includes('/demo/'))).toEqual([])
    })

    test('each text can be read', async ({ page }) => {
      await page.goto('')
      const values = await page.evaluate(contrastOfTexts)
      expect(values.length).toBeGreaterThan(20)
      expect(values.filter(({ contrast }) => contrast < 4.5)).toEqual([])
    })
  })
}

/** Runs in the page: the contrast of each text with the surface behind it. */
function contrastOfTexts() {
  const pixel = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
  const brush = pixel.getContext('2d', { willReadFrequently: true })
  const draw = colors => {
    for (const color of colors) {
      brush.fillStyle = color
      brush.fillRect(0, 0, 1, 1)
    }
    return [...brush.getImageData(0, 0, 1, 1).data].slice(0, 3)
  }
  const luminance = rgb => {
    const [red, green, blue] = rgb.map(value => {
      const part = value / 255
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }
  const surfaces = element =>
    element ? [...surfaces(element.parentElement), getComputedStyle(element).backgroundColor] : []
  const hasText = element => [...element.childNodes].some(node => node.nodeType === 3 && node.textContent.trim())
  return [...document.body.querySelectorAll('*')].filter(hasText).map(element => {
    const behind = surfaces(element)
    const pair = [draw(behind), draw([...behind, getComputedStyle(element).color])].map(luminance)
    const [dark, light] = pair.sort((a, b) => a - b)
    return { text: element.textContent.trim().slice(0, 40), contrast: (light + 0.05) / (dark + 0.05) }
  })
}

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`nothing is wider than a page of ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('')
    await readAll(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const wider = await page.locator('pre').evaluateAll(all => all.filter(part => part.scrollWidth > part.clientWidth))
    expect(wider).toEqual([])
  })
}

test('a larger text of the browser makes each text larger, and nothing wider', { tag: '@phone' }, async ({ page }) => {
  await page.goto('')
  await readAll(page)
  const sizes = () =>
    page
      .locator('.lead, .button, section > p, h3, .two p, pre, footer p')
      .evaluateAll(all => all.map(part => parseFloat(getComputedStyle(part).fontSize)))
  const usual = await sizes()
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  const large = await sizes()
  usual.forEach((size, index) => expect(large[index]).toBeCloseTo(2 * size, 1))
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})

test('the keyboard goes from button to button, and shows where it is', async ({ page }) => {
  await page.goto('')
  await page.keyboard.press('Tab')
  const first = page.getByRole('link', { name: 'Take it for a spin' }).first()
  await expect(first).toBeFocused()
  await expect(first).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'The next one is yours to write.' })).toBeInViewport()
})

test('a person who wants less motion gets none', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('')
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto')
})

test('a wrong address leads back to the first page, also from a deep one', async ({ page, problems }) => {
  problems.expectRefusal(404)
  const answer = await page.goto('no/such/page')
  expect(answer.status()).toBe(404)
  await expect(page.getByRole('heading')).toHaveText('This page stood you up.')
  await expect(page.locator('img')).toHaveJSProperty('complete', true)
  await page.getByRole('link', { name: 'Back to where things exist' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^You were going to write a novel/)
})
