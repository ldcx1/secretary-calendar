import { expect, test, TODAY } from './fixtures.js'

// "Stop" in a talk, at each moment. The program around the calendar is a stand-in here: it answers when the test says so.
test.use({ host: 'examples.small_host' })

const everywhere = { tag: '@everywhere' }

const QUESTION = 'When can I postpone this?'
const ANSWER = 'Saturday is free.'
const LOOKS = 3_500 // milliseconds. Without events, the page looks each 3 seconds for the answer.

/** The one talk of a program. As in Hermes, a "Stop" that comes before the question finds nothing to stop. */
class Program {
  words = []
  works = false
  calls = []
  gates = {}
  /** Hermes keeps no question that you stop in the moment when the agent begins. */
  isForgetful = false

  async join(page) {
    await page.route('**/api/host/talk', async route => {
      const { do: what, text } = route.request().postDataJSON()
      this.calls.push(what)
      await this.gates[what]?.promise
      await route.fulfill({ json: this[what](text) || {} })
    })
  }

  /** From now on, calls of this kind wait until you call the function that you get. */
  hold(what) {
    this.gates[what] = Promise.withResolvers()
    return () => {
      this.gates[what].resolve()
      delete this.gates[what]
    }
  }

  async gets(what) {
    await expect.poll(() => this.calls, { timeout: 10_000 }).toContain(what)
    this.calls = this.calls.filter(call => call !== what)
  }

  create() {
    return { session: 'the-talk' }
  }

  read() {
    return { messages: this.words, running: this.works }
  }

  send(content) {
    this.words = [...this.words, { role: 'user', content }]
    this.works = true
  }

  stop() {
    if (this.works && this.isForgetful) this.words = this.words.slice(0, -1)
    this.works = false
  }

  /** The agent has its answer. When it was stopped, it says nothing. */
  answer() {
    if (this.works) this.words = [...this.words, { role: 'assistant', content: ANSWER }]
    this.works = false
  }
}

/** The open talk of a new task, as the person sees it. */
class Talk {
  constructor(calendar, page) {
    this.calendar = calendar
    this.program = new Program()
    this.box = page.getByRole('region', { name: 'Talk with the secretary' })
    this.field = this.box.getByRole('textbox')
    this.mine = this.box.locator('.mine')
    this.theirs = this.box.locator('.theirs')
    this.trouble = this.box.locator('.trouble')
    this.stop = calendar.button('Stop', { exact: true })
    this.again = calendar.button('Ask again')
  }

  async open() {
    await this.calendar.open()
    await this.calendar.edit('Dentist again')
    await this.calendar.button('Discuss').click()
    await expect(this.field).toBeVisible()
  }

  async ask(question = QUESTION) {
    await this.field.fill(question)
    await this.calendar.button('Send', { exact: true }).click()
  }

  async askAndHear(question) {
    await this.ask(question)
    await this.program.gets('send')
    this.program.answer()
    await expect(this.theirs.last()).toHaveText(ANSWER)
    await expect(this.stop).toHaveCount(0)
  }

  async expectStopped(...questions) {
    await expect(this.trouble).toContainText('You stopped it.', { timeout: 10_000 })
    await expect(this.mine).toHaveText(questions)
    await expect(this.stop).toHaveCount(0)
  }
}

const it = test.extend({
  talk: async ({ calendar, page, server }, use) => {
    await server.add('Dentist again', { start: `${TODAY}T15:00` })
    const talk = new Talk(calendar, page)
    await talk.program.join(page)
    await talk.open()
    await use(talk)
  },
})

for (const [which, before] of [
  ['the first question', []],
  ['the next question', ['When is the best time?']],
  ['a question that you asked before', [QUESTION]],
]) {
  it(`before the program has ${which}: it is stopped there, and you can ask again`, everywhere, async ({ talk }) => {
    const { program } = talk
    for (const question of before) await talk.askAndHear(question)
    const letGo = program.hold('send')
    await talk.ask()
    await program.gets('send')
    await talk.stop.click()
    letGo()
    await talk.expectStopped(...before, QUESTION)
    program.answer()
    await talk.again.click()
    await program.gets('send')
    program.answer()
    await expect(talk.theirs).toHaveText([...before, QUESTION].map(() => ANSWER))
    await expect(talk.mine).toHaveText([...before, QUESTION])
    await expect(talk.trouble).toHaveCount(0)
  })

  it(`the program did not keep ${which}: it stays in the talk`, everywhere, async ({ talk }) => {
    const { program } = talk
    for (const question of before) await talk.askAndHear(question)
    program.isForgetful = true
    await talk.ask()
    await program.gets('send')
    await talk.stop.click()
    await talk.expectStopped(...before, QUESTION)
    await talk.again.click()
    await program.gets('send')
    program.answer()
    await expect(talk.theirs).toHaveCount(before.length + 1)
    await expect(talk.mine).toHaveText([...before, QUESTION])
  })
}

it('a question that is long on its way stays in the talk, and nobody can send it twice', async ({ page, talk }) => {
  const { program } = talk
  const letGo = program.hold('send')
  await talk.ask()
  await program.gets('send')
  await page.waitForTimeout(LOOKS)
  await expect(talk.mine).toHaveText([QUESTION])
  await expect(talk.stop).toBeVisible()
  letGo()
  await program.gets('read')
  program.answer()
  await expect(talk.theirs).toHaveText([ANSWER])
})

/** The next question does not arrive. You get a function that ends the wait for it. */
async function loseQuestion({ page, problems, talk }) {
  problems.expect(/./)
  const { promise: stopped, resolve: letGo } = Promise.withResolvers()
  await page.route('**/api/host/talk', async route => {
    if (route.request().postDataJSON().do !== 'send') return route.fallback()
    talk.program.calls.push('send')
    await stopped
    return route.abort()
  })
  await talk.ask()
  await talk.program.gets('send')
  return letGo
}

it('stopped, and then it did not arrive: the question is in the field again', async ({ page, problems, talk }) => {
  const letGo = await loseQuestion({ page, problems, talk })
  await talk.stop.click()
  letGo()
  await expect(talk.trouble).toHaveText('Your question was not sent: No connection to the calendar. It is still here.')
  await expect(talk.field).toHaveValue(QUESTION)
  await expect(talk.mine).toHaveCount(0)
})

it('it did not arrive, and you wrote the next one already: both stay', async ({ page, problems, talk }) => {
  const letGo = await loseQuestion({ page, problems, talk })
  await talk.field.fill('Make it shorter')
  letGo()
  await expect(talk.trouble).toContainText('Your question was not sent')
  await expect(talk.trouble).toContainText('Ask again')
  await expect(talk.mine).toHaveText([QUESTION])
  await expect(talk.field).toHaveValue('Make it shorter')
})

it('at the last word the answer is there, and two quick presses are as one', async ({ talk }) => {
  const { program } = talk
  await talk.ask()
  await program.gets('send')
  const letGo = program.hold('stop')
  await talk.stop.click()
  await program.gets('stop')
  program.answer()
  letGo()
  await expect(talk.theirs).toHaveText([ANSWER])
  await expect(talk.trouble).toHaveCount(0)

  await talk.ask('Make it shorter')
  await program.gets('send')
  await talk.stop.dblclick()
  await talk.expectStopped(QUESTION, 'Make it shorter')
})

it('after a new load of the page', async ({ page, talk }) => {
  const { program } = talk
  await talk.ask()
  await program.gets('send')
  await page.reload()
  await talk.open()
  await expect(talk.mine).toHaveText([QUESTION])
  await talk.stop.click()
  await talk.expectStopped(QUESTION)
  program.answer()
  await expect(talk.theirs).toHaveCount(0)
})
