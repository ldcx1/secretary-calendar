import { mkdirSync, writeFileSync } from 'node:fs'
import { asAvif } from '../../website/avif.js'
import { expect, test, TODAY } from '../browser/fixtures.js'

// The pictures of the website: see website/pages/index.html. When the look of the calendar changes, make them again:
//
//   tests/run.sh website_pictures
//   cp tests/report/pictures/website/* website/pictures/

const OUT = `${import.meta.dirname}/../report/pictures/website`
const QUALITY = { quality: 50, speed: 4 }

test.beforeAll(() => mkdirSync(OUT, { recursive: true }))

/** The browser reads the PNG, because Node cannot. */
async function pixelsOf(context, png) {
  const page = await context.newPage()
  const picture = await page.evaluate(async source => {
    const image = new Image()
    image.src = `data:image/png;base64,${source}`
    await image.decode()
    const { width, height } = image
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    const drawing = canvas.getContext('2d')
    drawing.drawImage(image, 0, 0)
    const { data } = drawing.getImageData(0, 0, width, height)
    return { width, height, pixels: new Uint8Array(data.buffer).toBase64() }
  }, png.toString('base64'))
  await page.close()
  return { ...picture, pixels: Buffer.from(picture.pixels, 'base64') }
}

const LAPTOP = '1440'
const PHONE = '390'

/** `steps` can give the part of the page that belongs into the picture. */
function picture(name, on, viewport, steps, { type = 'avif' } = {}) {
  test.describe(() => {
    test.use({ viewport, deviceScaleFactor: type === 'png' ? 1 : 2 })
    test(`${name} ${on}`, async ({ calendar, page, context, server }, testInfo) => {
      const [width, mode] = testInfo.project.name.split('-')
      test.skip(width !== on, `only for ${on}`)
      await calendar.open()
      const clip = await steps?.({ calendar, page, server })
      await page.mouse.move(0, 0)
      const png = await page.screenshot({ animations: 'disabled', clip })
      writeFileSync(
        `${OUT}/${name}-${mode}.${type}`,
        type === 'png' ? png : await asAvif(await pixelsOf(context, png), QUALITY),
      )
    })
  })
}

const closePanel = async calendar => {
  await calendar.button('Things without a time (S)').click()
  await calendar.settled()
}

const openPanel = async calendar => {
  if (calendar.phone) await calendar.button('Things without a time (S)').click()
}

const openHabit = async calendar => {
  await calendar.frame('Write the novel', TODAY).locator('.tt').click()
  await expect(calendar.window).toBeVisible()
}

const showPlan = async calendar => {
  await calendar.button(/^Plan:/).click()
  await calendar.button('Show a proposal').click()
  await expect(calendar.proposal).toBeVisible()
  await calendar.settled()
}

const showProposalOfAgent = async (calendar, server) => {
  const [{ id }] = await server.tasks({ text: 'website stuff' })
  server.agent('calendar_change', {
    title: 'A clear task',
    changes: [
      {
        do: 'edit',
        owner: `item:${id}`,
        why: 'The title names three jobs. The steps separate them.',
        set: {
          title: 'Repair the website of the bakery',
          minutes: 120,
          steps: ['Write the texts of the start page', 'Choose five pictures', 'Repair the contact form'],
        },
      },
    ],
  })
  await calendar.page.reload()
  await openPanel(calendar)
  await calendar.panel.getByRole('button', { name: /waits? for you/ }).click()
  await expect(calendar.proposal).toBeVisible()
  await calendar.settled()
}

const WIDE = { width: 1440, height: 780 }
const TALL = { width: 390, height: 844 }

/** From today to the end of the week, and the panel beside it. */
const restOfWeek = async calendar => {
  const { x } = await calendar.column(TODAY).boundingBox()
  const { y: top } = await calendar.grid.boundingBox()
  return { x: x - 2, y: top, width: WIDE.width - x - 14, height: 520 }
}

picture('week', LAPTOP, { width: 1280, height: 780 }, ({ calendar }) => closePanel(calendar))
picture('week-phone', PHONE, TALL)
// For the README, and for a message with a link to the website. Other pages show it, and not each of them knows AVIF.
picture('preview', LAPTOP, { width: 1200, height: 630 }, ({ calendar }) => closePanel(calendar), { type: 'png' })

picture('places', LAPTOP, { width: 1240, height: 780 }, async ({ calendar }) => {
  await closePanel(calendar)
  await calendar.view('Month')
  await calendar.settled()
  const { x, y, width } = await calendar.grid.boundingBox()
  const { y: next } = await calendar.grid.locator('[data-date="2026-12-28"]').first().boundingBox()
  return { x, y, width, height: next - y }
})
picture('habits', LAPTOP, { width: 1280, height: 780 }, async ({ calendar }) => {
  await closePanel(calendar)
  await openHabit(calendar)
  const { x, y, width } = await calendar.grid.boundingBox()
  return { x, y, width, height: 560 }
})
picture('plan', LAPTOP, WIDE, async ({ calendar }) => {
  await showPlan(calendar)
  return restOfWeek(calendar)
})
picture('agents', LAPTOP, WIDE, async ({ calendar, server }) => {
  await showProposalOfAgent(calendar, server)
  return restOfWeek(calendar)
})

/** The window at the lower edge of a phone, and a little of the day above it. */
const lowerPart = async window => {
  await window.evaluate(async sheet => {
    const whole = sheet.closest('.side') || sheet
    await Promise.all(whole.getAnimations({ subtree: true }).map(animation => animation.finished))
    for (const part of [sheet, ...sheet.querySelectorAll('*')]) part.scrollTop = 0
  })
  const { y } = await window.boundingBox()
  return { x: 0, y: y - 40, width: TALL.width, height: TALL.height - y + 40 }
}

picture('places-phone', PHONE, TALL, async ({ calendar }) => {
  await calendar.view('3 days')
  await calendar.settled()
  return { x: 0, y: 104, width: 390, height: 440 }
})
picture('habits-phone', PHONE, TALL, async ({ calendar }) => {
  await openHabit(calendar)
  return lowerPart(calendar.window)
})
picture('plan-phone', PHONE, TALL, async ({ calendar }) => {
  await showPlan(calendar)
  return lowerPart(calendar.proposal)
})
picture('agents-phone', PHONE, TALL, async ({ calendar, server }) => {
  await showProposalOfAgent(calendar, server)
  return lowerPart(calendar.proposal)
})
