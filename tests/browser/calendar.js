import { expect } from '@playwright/test'
import { Finger } from './finger.js'

const escaped = text => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

const longDay = day =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(day),
  )

/** Nearer to its edge than this, the grid scrolls by itself while you pull: grid/edge-scroll.js. */
const SCROLLS = 40

/** A browser that has just started, on a busy computer, needs some seconds for its first page. */
const FIRST_DRAWING = 20_000 // milliseconds

export const middle = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

const touches = (one, two) =>
  one.x < two.x + two.width - 1 &&
  two.x < one.x + one.width - 1 &&
  one.y < two.y + two.height - 1 &&
  two.y < one.y + one.height - 1

/** Something can lie over a block. Playwright would pull it out also to the side, and then other days come. */
const pullOutUpOrDown = element => {
  const { left, top, width, height } = element.getBoundingClientRect()
  const onTop = document.elementFromPoint(left + width / 2, top + height / 2)
  if (!element.contains(onTop)) element.scrollIntoView({ block: 'center', inline: 'nearest' })
}

/** The page, as a person sees it: what stands on it, and what a hand does with it. */
export class Calendar {
  constructor(page, { phone, browserName }) {
    this.page = page
    this.phone = phone
    this.finger = phone ? new Finger(page, browserName) : null
    this.grid = page.locator('.fcbox')
    this.scroller = page.locator('.fcbox .roll')
    this.messages = page.locator('.toasts')
    this.hint = page.locator('.hint')
    this.panel = page.locator('aside.side')
  }

  // What stands on the page

  /** The page has some more days on both sides of the ones that you see. Nobody can reach what stands on them. */
  seen(locator) {
    return locator.and(this.page.locator(':not([inert], [inert] *)'))
  }

  /** A block by its title: a task, an event, a habit or a special day. */
  block(title, { day } = {}) {
    const place = day ? this.grid.locator(`[data-date="${day}"]`) : this.grid
    return place.getByRole('button', { name: new RegExp(`^[^,]+, ${escaped(title)}(,|$)`) })
  }

  /** A thing without a day, in the panel at the side. */
  waitingInPanel(title) {
    return this.panel.getByRole('button', { name: new RegExp(`^${escaped(title)}`) })
  }

  /** The head of a block that stands behind others: a habit that is a frame, or a task with its subtasks. */
  frame(title, day) {
    return this.column(day)
      .locator('.fr')
      .filter({ has: this.page.locator('.tt', { hasText: new RegExp(`^${escaped(title)}$`) }) })
  }

  /** What stands inside a frame: the boxes of the frame, of its title and of its day, and the blocks that lie on it. */
  async insideOf(title, day) {
    const frame = this.frame(title, day)
    await expect(frame).toBeVisible()
    const [outer, head, column] = await Promise.all(
      [frame, frame.locator('.tt'), this.column(day)].map(part => part.boundingBox()),
    )
    const blocks = []
    for (const block of await this.column(day).locator('.ev').all()) {
      const name = await block.locator('.tt').textContent()
      blocks.push({
        title: name,
        box: await block.boundingBox(),
        clash: /\bclash\b/.test(await block.getAttribute('class')),
      })
    }
    const inside = blocks.filter(({ box }) => touches(box, outer))
    return { frame: outer, head, column, inside, onTitle: inside.filter(({ box }) => touches(box, head)) }
  }

  column(day) {
    return this.grid.locator(`.ln[data-date="${day}"]`)
  }

  /** The name of a day above its column. */
  dayHead(day) {
    const name = new RegExp(`^${longDay(day)}.*Change the place`)
    return this.grid.getByRole('button', { name })
  }

  get headOfToday() {
    return this.grid.getByRole('button', { name: /, today\. .*Change the place/ })
  }

  /** The form, a card or a window that is open, not the lists of a time in it. */
  get window() {
    return this.page.locator('.wd [role=dialog]:is(.pop, .sheet, .dialog)')
  }

  get title() {
    return this.window.getByRole('textbox', { name: 'Title' })
  }

  get day() {
    return this.window.getByRole('combobox', { name: 'Day', exact: true })
  }

  /** The days of a month below the field of a day. */
  get daysToChoose() {
    return this.window.getByRole('dialog', { name: /: choose$/ })
  }

  get time() {
    return this.window.getByRole('combobox', { name: /^(What time\?|Time)/ })
  }

  /** The question of a new task that has no answer yet. */
  get question() {
    return this.window.getByRole('combobox', { name: 'What time?' })
  }

  get length() {
    return this.window.getByRole('combobox', { name: 'Length' })
  }

  get note() {
    return this.window.getByRole('textbox', { name: 'Note' })
  }

  /** The proposal of a plan or of an agent. */
  get proposal() {
    return this.page.locator('.proposal')
  }

  /** A day of the month, not its head: the free ground below it. */
  cell(day) {
    return this.grid.locator(`.cl[data-date="${day}"]`)
  }

  /** The buttons with the places: in the panel at the side, and in the mode "Places". */
  placeToTake(name) {
    return this.panel.getByRole('group', { name: 'Take a place' }).getByRole('button', { name, exact: true })
  }

  /** Where a hand takes such a button. At the side it can stand below what you see. */
  async placeInHand(name) {
    const chip = this.placeToTake(name)
    await chip.scrollIntoViewIfNeeded()
    return middle(await chip.boundingBox())
  }

  /** What the mode "Places" shows from a day to a day. */
  bar(name) {
    return this.seen(this.grid.locator('.ev.stay', { hasText: name }))
  }

  button(name, options) {
    return this.page.getByRole('button', { name, ...options })
  }

  // What a hand does

  async open() {
    await this.page.goto('/')
    await this.settled()
  }

  /** A calendar without a block that `settled` could wait for. */
  async openEmpty() {
    await this.page.goto('/')
    await expect(this.grid.locator('[data-date]').first()).toBeVisible({ timeout: FIRST_DRAWING })
  }

  /** The grid and its blocks have found their place: only then a point on the page means something. */
  async settled() {
    await expect(this.grid.locator('.ev, .fr').first()).toBeVisible({ timeout: FIRST_DRAWING })
    await this.page.evaluate(async () => {
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
      const places = () =>
        [...document.querySelectorAll('.fcbox :is(.ev, .fr, .rn)')]
          .map(block => Object.values(block.getBoundingClientRect().toJSON()).join())
          .join(';')
      await document.fonts.ready
      let last = places()
      for (let still = 0; still < 4;) {
        await frame()
        const now = places()
        still = now === last ? still + 1 : 0
        last = now
      }
    })
  }

  async tab(name) {
    await this.page
      .getByRole('navigation', { name: 'Parts of the calendar' })
      .getByRole('button', { name, exact: true })
      .click()
  }

  /** You were in another tab, and come back: the page asks for the news at once. */
  async comeBack() {
    await this.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  }

  async view(name) {
    if (this.phone) {
      await this.page.getByRole('combobox', { name: 'View' }).selectOption({ label: name })
      return
    }
    const radio = this.page.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name, exact: true })
    if (await radio.isVisible()) {
      await radio.click()
      return
    }
    await this.button('More views').click()
    await this.page.getByRole('menuitem', { name }).click()
  }

  /** Turn a switch of a window. Its box lies under a drawing, so the click goes to its line. */
  async turn(name, on = true) {
    const box = this.window.getByRole('switch', { name })
    await expect(box).toBeChecked({ checked: !on })
    await box.locator('..').click()
    await expect(box).toBeChecked({ checked: on })
  }

  /** The mode in which you say where you will be. */
  async openPlaces() {
    if (this.phone) await this.menu('Places')
    else await this.button(/^Places: /).click()
    await expect(this.panel.getByRole('heading', { name: 'Places' })).toBeVisible()
  }

  async closeWindow() {
    await this.window.getByRole('button', { name: 'Close', exact: true }).click()
    await this.expectClosed()
  }

  async menu(item) {
    await this.button('More', { exact: true }).click()
    await this.page.getByRole('menuitem', { name: item }).click()
  }

  async settings(part) {
    await this.menu('Settings')
    await this.window.getByRole('navigation').getByRole('button', { name: part }).click()
  }

  async newForm() {
    if (this.phone) await this.button('New task (N)').click()
    else await this.page.keyboard.press('n')
    await expect(this.title).toBeFocused()
  }

  /** Open the form for something new and write its words. It is not saved yet, but the server has read the words. */
  async write(words) {
    await this.newForm()
    const read = this.page.waitForResponse(answer => new URL(answer.url()).pathname.endsWith('/quick'))
    await this.title.fill(words)
    await (await read).finished()
    await this.nextDrawing()
  }

  /** What the page has got stands on the screen. */
  async nextDrawing() {
    await this.page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }

  /** A hand that is quicker than the server: it presses the button before the words are read. */
  async writeAndPressAtOnce(words, button = this.window.locator('footer .main')) {
    await expect(this.title).toBeFocused()
    await button.evaluate((element, text) => {
      document.execCommand('insertText', false, text)
      element.click()
    }, words)
  }

  /** It waits until the days stand still: before that, nobody can press the things of a day that comes in. */
  async clickTitle(block) {
    const title = this.seen(block.locator('.tt'))
    await title.evaluate(pullOutUpOrDown)
    await title.click()
  }

  /** Open the form or the card of a block with a click on its title. */
  async edit(title, options) {
    await this.clickTitle(this.block(title, options).first())
    await expect(this.window).toBeVisible()
  }

  async moreFields() {
    const row = this.button('Note, steps, tags, reminder')
    if (await row.isVisible()) await row.click()
  }

  async add() {
    await this.window.getByRole('button', { name: 'Add', exact: true }).click()
  }

  async save() {
    await this.window.getByRole('button', { name: 'Save', exact: true }).click()
  }

  /** Close the form without saving, and say yes to the question. */
  async throwAway() {
    await this.window.getByRole('button', { name: 'Close', exact: true }).click()
    await this.window.getByRole('button', { name: 'Throw away' }).click()
    await this.expectClosed()
  }

  async undo() {
    await this.messages.getByRole('button', { name: 'Undo' }).last().click()
  }

  async expectMessage(text) {
    await expect(this.messages).toContainText(text)
  }

  /** The window is gone, and also the shield that catches the second click of a double click. */
  async expectClosed() {
    await expect(this.window).toHaveCount(0)
    await expect(this.page.locator('.shield')).toHaveCount(0)
  }

  /** The lists of a time show these lines, and each list stands still on its line. */
  async expectLists(...lines) {
    const lists = this.window.locator('.wheels').getByRole('listbox')
    await expect(lists.getByRole('option', { selected: true })).toHaveText(lines)
    const offLine = all =>
      all.map(list => {
        const chosen = list.querySelector('[aria-selected=true]')
        return Math.abs(list.scrollTop - [...list.children].indexOf(chosen) * chosen.offsetHeight) >= 2
      })
    await expect.poll(() => lists.evaluateAll(offLine)).toEqual(lines.map(() => false))
  }

  // Points in the grid

  /** Scroll so that this hour is the first one that you see. */
  async scrollTo(time) {
    const [hour, minute] = time.split(':').map(Number)
    await this.scroller.evaluate(
      (el, part) => (el.scrollTop = el.querySelector('.hours').offsetHeight * part),
      (hour * 60 + minute) / 1440,
    )
    await this.settled()
  }

  /** The part of the grid where you see hours: below the heads, and beside the names of the hours. */
  async hoursArea() {
    return this.scroller.evaluate(el => {
      const { right, bottom } = el.querySelector('.corner').getBoundingClientRect()
      const { left, top } = el.getBoundingClientRect()
      return { left: right, right: left + el.clientWidth, top: bottom, bottom: top + el.clientHeight }
    })
  }

  /** The days that stand on the page, from left to right. */
  async days() {
    return this.grid.locator('.ln:not([inert])').evaluateAll(lanes => lanes.map(lane => lane.dataset.date))
  }

  /** How many pixels the first day is away from the names of the hours. It is 0 when the days stand still. */
  async offTheEdge() {
    return this.scroller.evaluate(el => {
      const edge = el.querySelector('.rail').getBoundingClientRect().right
      const places = [...el.querySelectorAll('.ln')].map(lane => Math.abs(lane.getBoundingClientRect().left - edge))
      return Math.min(...places)
    })
  }

  /** The days have stopped, and this one is the first of them. */
  async expectFirstDay(day) {
    await expect.poll(async () => (await this.days())[0]).toBe(day)
    await expect.poll(() => this.offTheEdge()).toBeLessThan(0.5)
  }

  /** The point of an hour in the column of a day, a little below its line. It must be on the screen: see `scrollTo`. */
  async slot(day, time) {
    const minute = Number(time.slice(3))
    const line = `${time.slice(0, 2)}:${minute < 30 ? '00' : '30'}:00`
    const column = await this.column(day).boundingBox()
    const row = await this.grid.locator(`[data-time="${line}"]`).first().boundingBox()
    const y = row.y + ((minute % 30) / 30) * row.height + 3
    const { top, bottom } = await this.hoursArea()
    expect(y, `${time} is above what you see`).toBeGreaterThan(top)
    expect(y, `${time} is below what you see`).toBeLessThan(bottom)
    return { x: column.x + column.width / 2, y }
  }

  /**
   * Where a hand takes a block: near its top, so that the top goes to the hour where it lets go.
   * It waits for the shield of a window that closes: Playwright scrolls the grid when something lies on the block.
   */
  async grip(block) {
    await expect(this.page.locator('.shield')).toHaveCount(0)
    await block.click({ trial: true, position: { x: 12, y: 8 } })
    const { x, y, width, height } = await block.boundingBox()
    return { x: x + width / 2, y: y + Math.min(9, height / 2), above: Math.min(9, height / 2) }
  }

  /**
   * Pull from one point to another in small steps, as a hand does it: the grid does not see a jump.
   * `during` runs before the hand lets go.
   */
  async pull(from, to, { during, letGo = true } = {}) {
    await this.expectThatNothingScrollsAt(to)
    if (this.phone) {
      await this.finger.hold(from)
      await this.finger.move(from, to)
      await during?.()
      if (letGo) await this.finger.up()
      return
    }
    const { mouse } = this.page
    await mouse.move(from.x, from.y)
    await mouse.down()
    await mouse.move(to.x, to.y, { steps: 12 })
    await during?.()
    if (letGo) await mouse.up()
  }

  async expectThatNothingScrollsAt({ y }) {
    if (!(await this.grid.locator('.hours').count())) return
    const { top, bottom } = await this.hoursArea()
    const { above, below } = await this.scroller.evaluate(el => ({
      above: el.scrollTop > 0,
      below: el.scrollTop + el.clientHeight < el.scrollHeight - 1,
    }))
    if (y < top || y > bottom) return
    if (above) expect(y - top, 'too near the top of the grid: use scrollTo first').toBeGreaterThan(SCROLLS)
    if (below) expect(bottom - y, 'too near the end of the grid: use scrollTo first').toBeGreaterThan(SCROLLS)
  }

  /** Pull a block, so that it starts at this hour of this day. */
  async pullTo(block, day, time, options) {
    const from = await this.grip(block)
    const to = await this.slot(day, time)
    await this.pull(from, { x: to.x, y: to.y + from.above - 2 }, options)
  }
}
