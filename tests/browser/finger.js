/**
 * A finger that holds, pulls and swipes. Playwright itself has only a tap.
 * In Chromium these are real touches. WebKit has no way for that, so there the page gets events that the test makes:
 * they show that our own code understands them, and not that a list scrolls.
 */
export class Finger {
  #session = null
  #at = null

  constructor(page, browserName) {
    this.page = page
    this.real = browserName === 'chromium'
  }

  async #touch(type, point) {
    this.#at = point ?? this.#at
    if (!this.real) return this.page.evaluate(sendTouch, { type, point: this.#at })
    this.#session ??= await this.page.context().newCDPSession(this.page)
    const touchPoints = type === 'touchEnd' ? [] : [{ x: point.x, y: point.y }]
    return this.#session.send('Input.dispatchTouchEvent', { type, touchPoints })
  }

  /** The grid takes a finger for a pull after 350 ms. */
  async hold(point) {
    await this.#touch('touchStart', point)
    await this.page.waitForTimeout(450)
  }

  async down(point) {
    await this.#touch('touchStart', point)
  }

  async move(from, to, steps = 12) {
    for (let step = 1; step <= steps; step++) {
      const part = step / steps
      await this.#touch('touchMove', { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part })
      await this.page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    }
  }

  async up() {
    await this.#touch('touchEnd')
  }

  /** The finger is still quick when it goes up, so what it moves rolls on. */
  async flick(from, to) {
    await this.down(from)
    await this.move(from, to)
    await this.up()
  }

  /** Move a list or a page, and stop before the finger goes up: so it does not roll on. */
  async swipe(from, to) {
    await this.down(from)
    await this.move(from, to)
    await this.page.waitForTimeout(120)
    await this.up()
  }
}

function sendTouch({ type, point }) {
  const state = (window.__finger ??= {})
  const at = { clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }
  if (type === 'touchStart') state.target = document.elementFromPoint(point.x, point.y)
  const name = type.toLowerCase()
  const pointer = { touchstart: 'pointerdown', touchmove: 'pointermove', touchend: 'pointerup' }[name]
  state.target.dispatchEvent(new PointerEvent(pointer, { ...at, pointerType: 'touch', isPrimary: true, pointerId: 7 }))
  const touch = {
    identifier: 7,
    target: state.target,
    clientX: point.x,
    clientY: point.y,
    pageX: point.x,
    pageY: point.y,
  }
  const event = new Event(name, { bubbles: true, cancelable: true })
  const list = name === 'touchend' ? [] : [touch]
  Object.assign(event, { touches: list, targetTouches: list, changedTouches: [touch] })
  state.target.dispatchEvent(event)
}
