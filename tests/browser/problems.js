/** The browser says this when a size changes twice in one frame. It draws the second change in the next frame: no fault. */
const ONE_FRAME_LATER = /^ResizeObserver loop/

/** What a page must not do: throw, complain in the console, or ask another address. */
export class Problems {
  #found = []
  #expected = []

  /** `known`: what somebody else writes into the console of this page. */
  constructor(home, known = []) {
    this.home = home
    this.known = known
  }

  async watch(context) {
    context.on('weberror', event => {
      const error = event.error()
      if (!ONE_FRAME_LATER.test(error.message)) this.#found.push(`error: ${error.stack || error}`)
    })
    context.on('console', message => {
      if (['error', 'warning'].includes(message.type())) {
        this.#found.push(`console ${message.type()}: ${message.text()} ${message.location().url}`)
      }
    })
    context.on('page', page => {
      page.on('crash', () => this.#found.push('the page crashed: did the tests have enough memory?'))
    })
    const isOutside = url => /^(https?|wss?):$/.test(url.protocol) && url.origin !== this.home
    await context.route(isOutside, route => {
      this.#found.push(`request to another address: ${route.request().url()}`)
      return route.abort()
    })
  }

  expect(...patterns) {
    this.#expected.push(...patterns)
  }

  /** The server says no. The browser writes that into the console. */
  expectRefusal(status = 400) {
    this.expect(new RegExp(`the server responded with a status of ${status}`))
  }

  expectNoConnection() {
    this.expect(
      /ERR_INTERNET_DISCONNECTED|ERR_CONNECTION_REFUSED|WebKit encountered an internal error|Could not connect/,
    )
  }

  unexpected() {
    return this.#found.filter(text => ![...this.known, ...this.#expected].some(pattern => pattern.test(text)))
  }

  missing() {
    return this.#expected.filter(pattern => !this.#found.some(text => pattern.test(text))).map(String)
  }
}
