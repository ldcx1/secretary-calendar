// The page of Hermes has its own size of the interface, from 50 % to 200 %. The browser then has two kinds of pixels.
import { middle } from './calendar.js'
import { expect, FRI, test, TODAY, WED } from './fixtures.js'
import { expectInside } from './windows.js'
import { menusStayInside, windowsStayInside } from './windows-inside.js'

for (const scale of [0.8, 1.25, 1.5]) {
  test.describe(`at a size of ${scale * 100} %`, () => {
    test.use({ scale, viewport: { width: 1600, height: 1100 } })

    menusStayInside(test, scale)

    test('the card of a block opens beside the block', async ({ calendar, page }) => {
      await calendar.open()
      await calendar.edit('Review the contract')
      await expectInside(page, 'the card')
      const block = await calendar.block('Review the contract').boundingBox()
      const card = await calendar.window.boundingBox()
      const beside = Math.min(Math.abs(card.x - block.x - block.width), Math.abs(block.x - card.x - card.width))
      expect(beside).toBeLessThan(16 * scale)
    })

    test('a pull goes to the hour under the hand', async ({ calendar, server }) => {
      await server.add('Buy stamps', { start: `${TODAY}T12:00`, minutes: 30 })
      await calendar.open()
      await calendar.scrollTo('11:00')
      await calendar.pullTo(calendar.block('Buy stamps'), FRI, '13:30')
      await calendar.expectMessage('Buy stamps')
      expect(await server.times('Buy stamps')).toEqual([`${FRI} 13:30 to 14:00`])
    })

    test('a thing from the panel stays under the hand on its way', async ({ calendar, page, server }) => {
      await server.add('Buy stamps')
      await calendar.open()
      await calendar.scrollTo('12:00')
      const from = await calendar.grip(calendar.waitingInPanel('Buy stamps'))
      const thing = await calendar.panel.locator('.thing', { hasText: 'Buy stamps' }).boundingBox()
      const way = { x: from.x + 40, y: from.y + 60 }
      await calendar.pull(from, way, { letGo: false })
      const pulled = await page.locator('.wd > .thing').boundingBox()
      expect(Math.abs(pulled.x - thing.x - 40)).toBeLessThan(1)
      expect(Math.abs(pulled.y - thing.y - 60)).toBeLessThan(1)
      expect(Math.abs(pulled.width - thing.width)).toBeLessThan(1)
      const to = await calendar.slot(FRI, '13:30')
      await page.mouse.move(to.x, to.y + 2, { steps: 8 })
      await page.mouse.up()
      await calendar.expectMessage('Buy stamps')
      expect(await server.times('Buy stamps')).toEqual([`${FRI} 13:30 to 14:00`])
    })

    test('the head of a frame goes with the hand', async ({ calendar, server }) => {
      await calendar.open()
      await calendar.scrollTo('09:00')
      const title = middle(await calendar.frame('Job', WED).locator('.tt').boundingBox())
      const down = (await calendar.slot(WED, '10:30')).y - (await calendar.slot(WED, '09:30')).y
      const frame = calendar.frame('Job', WED)
      const before = await frame.boundingBox()
      await calendar.pull(
        title,
        { x: title.x, y: title.y + down },
        { during: async () => expect(Math.abs((await frame.boundingBox()).y - before.y - down)).toBeLessThan(2) },
      )
      await calendar.expectMessage('Only on this day')
      expect((await server.times('Job')).at(-1)).toBe(`${WED} 10:30 to 18:00`)
    })
  })
}

test.describe('each window at a size of 125 %', () => {
  test.use({ scale: 1.25, viewport: { width: 1440, height: 900 } })
  windowsStayInside(test)
})

test.describe('each window on a phone at a size of 115 %', { tag: '@phone' }, () => {
  test.use({ scale: 1.15 })
  windowsStayInside(test)
})
