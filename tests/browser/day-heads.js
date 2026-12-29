import { expect } from '@playwright/test'

export const VIEWS = ['Day', '3 days', 'Work week', 'Week', '2 weeks', '3 weeks', 'Month']
const A_HAIR = 0.02 // pixels

/** How far the two sides of each head are from the sides of its day, and how many heads there are. */
const measureHeads = grid =>
  grid.evaluate(box => {
    const visible = selector => [...box.querySelectorAll(selector)].filter(element => !element.closest('[inert]'))
    const sides = element => {
      const { left, right } = element.getBoundingClientRect()
      return [left, right]
    }
    const heads = visible('.hd').map(sides)
    const days = visible(box.querySelector('.ln') ? '.ln' : '.cl').map(sides)
    const distances = heads.flatMap((head, n) => head.map((side, end) => Math.abs(side - days[n][end])))
    return { count: heads.length, most: Math.max(...distances) }
  })

export const chooseView = async (calendar, view) => {
  await calendar.view('Week') // It leaves a view that only the menu has.
  await calendar.view(view)
  await calendar.settled()
}

const expectSamePlace = async (calendar, name) => {
  await expect
    .poll(async () => (await measureHeads(calendar.grid)).most, {
      message: `${name}: the heads stand beside their days`,
    })
    .toBeLessThan(A_HAIR)
}

export const countHeads = async calendar => (await measureHeads(calendar.grid)).count

// Each place in black, and nothing else. The colours of a day would hide a step.
const ONLY_THE_PLACES = `
  .wd .lanes { --paper: #fff !important }
  .wd .lanes .pl { --p1: #000 !important; --p2: #000 !important; --p3: #000 !important; --q2: #000 !important;
    --q3: #000 !important }
  .wd .lanes :is(.rail, .hd, .cl, .ln) * { visibility: hidden !important }
  .wd .lanes .ln .pl { visibility: visible !important }`

/** For each of these lines of the picture: where it goes from light to dark or back, in pixels of the screen. */
const readEdges = async ({ png, lines }) => {
  const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(png), letter => letter.charCodeAt(0))]))
  const { width, height } = picture
  const paper = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  paper.drawImage(picture, 0, 0)
  return lines.map(part => {
    const { data } = paper.getImageData(0, Math.round(part * height), width, 1)
    const isDark = Array.from({ length: width }, (_, x) => data[4 * x] < 128)
    return isDark.flatMap((dark, x) => (x > 0 && dark !== isDark[x - 1] ? [x] : []))
  })
}

/** A box can have the right place, and the browser still draws it a pixel beside it. So this looks at the picture. */
const expectNoStep = async (calendar, name) => {
  const { page, scroller } = calendar
  const style = await page.addStyleTag({ content: ONLY_THE_PLACES })
  const { clip, ends } = await scroller.evaluate(el => {
    const { left, top, width, height } = el.getBoundingClientRect()
    const bottomOf = selector => el.querySelector(selector).getBoundingClientRect().bottom - top
    return { clip: { x: left, y: top, width, height }, ends: [bottomOf('.heads'), bottomOf('.corner')] }
  })
  const [head, above] = ends
  const lines = [head - 4, above - 4, above + 60].map(y => y / clip.height)
  const picture = await page.screenshot({ clip, animations: 'disabled' })
  await style.evaluate(element => element.remove())
  const [heads, wholeDays, hours] = await page.evaluate(readEdges, { png: picture.toString('base64'), lines })
  expect(heads.length, `${name}: the heads have a colour`).toBeGreaterThan(0)
  expect({ wholeDays, hours }, `${name}: a step below the heads`).toEqual({ wholeDays: heads, hours: heads })
}

export const expectHeadsAboveDays = async (calendar, name) => {
  await expectSamePlace(calendar, name)
  if (await calendar.grid.evaluate(box => box.matches('.lanes'))) await expectNoStep(calendar, name)
}
