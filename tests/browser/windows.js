import { expect } from '@playwright/test'

const WINDOWS = '.wd :is(.pop, .sheet, .dialog, .many, .side.low), .wd [popover]'

/** Wait until nothing moves: no animation runs, and each open window has the same box for some frames. */
async function standStill(page) {
  await page.evaluate(async selector => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    const boxes = () =>
      [...document.querySelectorAll(selector)].map(el => JSON.stringify(el.getBoundingClientRect())).join()
    const isMoving = animation =>
      animation.playState === 'running' && Number.isFinite(animation.effect.getComputedTiming().endTime)
    let last = boxes()
    for (let still = 0; still < 6;) {
      await frame()
      const now = boxes()
      still = now === last && !document.getAnimations().some(isMoving) ? still + 1 : 0
      last = now
    }
  }, WINDOWS)
}

function faultsInPage(selector) {
  const page = document.querySelector('.wd')
  const outer = page.getBoundingClientRect()
  const right = Math.min(outer.right, innerWidth)
  const bottom = Math.min(outer.bottom, innerHeight)
  const zoom = outer.width / page.offsetWidth
  const least = (page.matches('.phone') ? 12 : 16) * zoom
  const faults = []
  if (page.scrollTop || page.scrollLeft || scrollX || scrollY) faults.push('the page itself has moved')
  const windows = [...document.querySelectorAll(selector)].filter(el => el.getBoundingClientRect().width)
  for (const el of windows) {
    const box = el.getBoundingClientRect()
    const name = `${el.className || 'list'} ${el.getAttribute('aria-label') || ''}`
    const gaps = {
      left: box.left - outer.left,
      top: box.top - outer.top,
      right: right - box.right,
      bottom: bottom - box.bottom,
    }
    for (const [side, gap] of Object.entries(gaps)) {
      if (gap < least - 0.6) faults.push(`${name}: the gap ${side} is ${gap.toFixed(1)}`)
    }
    for (const part of el.querySelectorAll(':scope > header, :scope > footer, .card > .head, .card > footer')) {
      const { top, bottom: low, left, right: far, height } = part.getBoundingClientRect()
      const isInside =
        top >= box.top - 0.6 && low <= box.bottom + 0.6 && left >= box.left - 0.6 && far <= box.right + 0.6
      if (!height || !isInside) faults.push(`${name}: its ${part.className || part.tagName} is cut off`)
    }
    for (const foot of el.querySelectorAll('.card > footer, .proposal footer, :scope > footer')) {
      const padding = side => parseFloat(getComputedStyle(foot)[`padding${side}`]) * zoom
      const inner = foot.getBoundingClientRect()
      for (const button of foot.querySelectorAll(':scope > button, :scope > :not(button) > button')) {
        const { left, right: far } = button.getBoundingClientRect()
        const isInMargins =
          left >= inner.left + padding('Left') - 12.6 * zoom && far <= inner.right - padding('Right') + 0.6
        if (!isInMargins) faults.push(`${name}: "${button.innerText || button.ariaLabel}" leaves its foot`)
      }
    }
    if (el.scrollWidth > el.clientWidth + 1 && !el.matches('.many')) faults.push(`${name}: wider than itself`)
  }
  return { open: windows.length, faults }
}

/** Each open window keeps its gap to the four sides of the page, and its title and its buttons are in view. */
export async function expectInside(page, what, { atLeast = 1 } = {}) {
  await expect.poll(async () => (await page.evaluate(faultsInPage, WINDOWS)).open, what).toBeGreaterThanOrEqual(atLeast)
  await standStill(page)
  expect((await page.evaluate(faultsInPage, WINDOWS)).faults, what).toEqual([])
}

/** A message covers no button that stays in its place: the bars, the head and the foot of a window. */
export async function expectMessageIsClear(page, text) {
  await expect(page.locator('.toasts')).toContainText(text)
  await standStill(page)
  const faults = await page.evaluate(() => {
    const outer = document.querySelector('.wd').getBoundingClientRect()
    const message = document.querySelector('.toasts')
    const box = message.getBoundingClientRect()
    const low = document.querySelector('.wd').matches('.phone') ? 12 : 40
    const found = []
    if (outer.bottom - box.bottom < low) found.push(`too low: ${outer.bottom - box.bottom}`)
    if (box.top < outer.top + 12) found.push('too high')
    const buttons =
      '.bar button, .bar select, .tabs button, .many button, footer button, .head button, .dialog > header button'
    for (const button of document.querySelectorAll(buttons)) {
      const { left, right, top, bottom, width } = button.getBoundingClientRect()
      const isCovered = width && left < box.right && right > box.left && top < box.bottom && bottom > box.top
      if (isCovered && !message.contains(button)) found.push(`it covers ${button.innerText || button.ariaLabel}`)
    }
    return found
  })
  expect(faults, text).toEqual([])
}

const lines = count => Array.from({ length: count }, (_, n) => `line ${n}`).join('\n')

/** Let the window of a task, an event, a habit or a special day grow as far as it can. */
export async function growTheWindow(calendar, name) {
  const { page, window } = calendar
  const time = window.locator('.item .time:not(:disabled)').first()
  if (await time.isVisible()) {
    await time.click()
    await expect(window.getByRole('listbox').first()).toBeVisible()
    await expectInside(page, `${name}, the lists of the time`)
    if (!calendar.phone) {
      await time.fill('99:99')
      await page.keyboard.press('Enter')
      await expect(page.getByRole('alert')).toBeVisible()
      await expectInside(page, `${name}, a wrong time`)
    }
    await page.keyboard.press('Escape')
    await expect(window.getByRole('listbox')).toHaveCount(0)
    await expect(window, 'Escape closes the lists, not the window').toBeVisible()
  }
  if (await calendar.day.isVisible()) {
    await calendar.day.click()
    await expect(calendar.daysToChoose).toBeVisible()
    await expectInside(page, `${name}, the days of a month`)
    await page.keyboard.press('Escape')
    await expect(calendar.daysToChoose).toHaveCount(0)
  }
  await calendar.moreFields()
  if (await calendar.note.isVisible()) {
    await expectInside(page, `${name}, all fields`)
    await calendar.note.fill(lines(30))
    await expectInside(page, `${name}, a long note`)
    for (let step = 0; step < 9; step++) {
      await calendar.button('Add a step').click()
      await page.keyboard.type(`step ${step}`)
    }
    await expectInside(page, `${name}, many steps`)
  }
  const details = window.locator('.details')
  if (await details.isVisible()) {
    await details.fill(lines(30))
    await expectInside(page, `${name}, long details`)
    await window.locator('.icons > button').click()
    await expectInside(page, `${name}, the icons`, { atLeast: 2 })
    await page.keyboard.press('Escape')
  }
  const repeat = window.getByRole('combobox', { name: 'Repeat' })
  if (await repeat.isVisible()) {
    await repeat.selectOption('own')
    await expectInside(page, `${name}, an own repeat`)
  }
  const menu = calendar.button(/^More for this/)
  if (await menu.isVisible()) {
    await menu.click()
    await expectInside(page, `${name}, its menu`, { atLeast: 2 })
    await page.keyboard.press('Escape')
  }
}

/** A click on the block that is nearest to a corner of the grid. `right` and `low` are 0 or 1. */
export async function openTheBlockNearCorner(calendar, { right, low }) {
  await calendar.settled()
  const block = await calendar.scroller.evaluate(
    (scroller, corner) => {
      const { left, top, width, height } = scroller.getBoundingClientRect()
      const grip = el => {
        const box = el.getBoundingClientRect()
        return { x: box.x + Math.min(70, box.width / 2), y: box.y + Math.min(9, box.height / 2) }
      }
      const canBePressed = el => {
        const { x, y } = grip(el)
        return el.contains(document.elementFromPoint(x, y))
      }
      const distance = el => {
        const { x, y, width: w, height: h } = el.getBoundingClientRect()
        return Math.hypot(x + w / 2 - left - corner.right * width, (y + h / 2 - top - corner.low * height) * 2)
      }
      const [nearest] = [...document.querySelectorAll('.fcbox .ev:not(.k-layer, .ghost)')]
        .filter(canBePressed)
        .sort((one, two) => distance(one) - distance(two))
      return { ...grip(nearest), name: nearest.getAttribute('aria-label') }
    },
    { right, low },
  )
  if (calendar.phone) await calendar.page.touchscreen.tap(block.x, block.y)
  else await calendar.page.mouse.click(block.x, block.y)
  return block.name
}

export const CORNERS = {
  'at the top left': { right: 0, low: 0 },
  'at the top right': { right: 1, low: 0 },
  'at the bottom left': { right: 0, low: 1 },
  'at the bottom right': { right: 1, low: 1 },
}
