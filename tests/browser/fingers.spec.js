import { expect, test } from './fixtures.js'

const FINGER = 44 // pixels
const MEASURING_FAULT = 2

/** The controls of a part of the page that a finger can miss: less than 44 pixels answer. */
const smallOnes = part =>
  part.evaluate((root, least) => {
    const answers = (control, x, y) => {
      const hit = document.elementFromPoint(x, y)
      return control.contains(hit) || [...(control.labels ?? [])].some(label => label.contains(hit))
    }
    const reach = (control, { x, y }, [stepX, stepY]) => {
      let far = 0
      while (far < least && answers(control, x + stepX * (far + 1), y + stepY * (far + 1))) far += 1
      return far
    }
    const isInSight = ({ left, right, top, bottom }) =>
      left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight
    return [...root.querySelectorAll('button, select, summary, input:not([type="checkbox"])')]
      .filter(control => control.checkVisibility() && isInSight(control.getBoundingClientRect()))
      .flatMap(control => {
        const box = control.getBoundingClientRect()
        const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
        if (!answers(control, middle.x, middle.y)) return []
        const width = reach(control, middle, [-1, 0]) + reach(control, middle, [1, 0])
        const height = reach(control, middle, [0, -1]) + reach(control, middle, [0, 1])
        const name = control.getAttribute('aria-label') || control.textContent
        return Math.min(width, height) < least ? [`${name}: ${width} x ${height}`] : []
      })
  }, FINGER - MEASURING_FAULT)

test('each button of a form has room for a finger', { tag: '@phone' }, async ({ calendar, page }) => {
  await calendar.open()
  await calendar.edit('Review the contract')
  await expect.poll(() => smallOnes(page.locator('.sheet footer'))).toEqual([])
  await calendar.closeWindow()
  await calendar.button(/^Plan:/).click()
  await expect.poll(() => smallOnes(calendar.window)).toEqual([])
})

test('a window that opens shows no keyboard and no ring', { tag: '@phone' }, async ({ calendar }) => {
  await calendar.open()
  await calendar.edit('Dentist')
  await expect(calendar.window).toBeFocused()
  await expect(calendar.window).toHaveCSS('outline-style', 'none')
})

test.describe('a small phone', () => {
  test.use({ viewport: { width: 360, height: 640 } })

  test(
    'the keyboard makes the page small: the form keeps its shape, and "Add" stays in sight',
    { tag: '@phone' },
    async ({ calendar, page }) => {
      await calendar.open()
      await calendar.newForm()
      await page.setViewportSize({ width: 360, height: 320 })
      await expect(calendar.title).toBeInViewport({ ratio: 1 })
      await expect(calendar.time).toBeInViewport({ ratio: 1 })
      await expect(calendar.window.locator('footer .main')).toBeInViewport({ ratio: 1 })
      await expect(page.locator('.wd')).not.toHaveClass(/turned/)
    },
  )

  test('a long day, a time and a length are not cut', { tag: '@phone' }, async ({ calendar }) => {
    await calendar.open()
    await calendar.write('Send the parcel wednesday 14:30 to 16:00')
    await expect(calendar.length).toHaveValue('1 h 30 min')
    const isCut = field => field.evaluate(element => element.scrollWidth > element.clientWidth)
    expect(await isCut(calendar.length)).toBe(false)
    expect(await isCut(calendar.window.locator('.day-field > b'))).toBe(false)
  })
})
