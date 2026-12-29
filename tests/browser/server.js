import { execFile, execFileSync, spawn } from 'node:child_process'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { tmpdir } from 'node:os'
import path from 'node:path'

export const PLUGIN = path.join(import.meta.dirname, '../..')
export const PYTHON = process.env.PYTHON || 'python3'

const TOOL_CALL = `
import json, sys
from core import tools
from core.calendar import Calendar
cal = Calendar(sys.argv[1])
print(tools.call(cal, sys.argv[2], json.loads(sys.argv[3]), "agent:helper", sys.argv[4] or None))`

const REMINDERS = `
import sys
from core import remind
from core.calendar import Calendar
remind.PAUSE = 0
remind.once(Calendar(sys.argv[1]))`

const SAVE_PASSWORD = `
import pathlib, sys
from core.serve import hash_of
pathlib.Path(sys.argv[1], "password").write_text(hash_of(sys.argv[2]))`

export const dayAfter = (day, days = 1) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)

/** "2026-12-24 15:00 to 15:30", "2026-12-24" for a whole day, "2026-12-24 to 2026-12-26" for three of them. */
export function when({ start, end, all_day: wholeDay }) {
  if (wholeDay) {
    const last = dayAfter(end, -1)
    return start === last ? start : `${start} to ${last}`
  }
  const sameDay = start.slice(0, 10) === end.slice(0, 10)
  return `${start.replace('T', ' ')} to ${sameDay ? end.slice(11) : end.replace('T', ' ')}`
}

export const newFolder = () => mkdtemp(path.join(tmpdir(), 'calendar-'))

export const clockOf = ({ now, zone }) => ({ ...process.env, CAL_NOW: now, CALENDAR_ZONE: zone })

const environmentOf = options => ({ ...clockOf(options), CALENDAR_FEED_ADDRESS: options.feedAddress || '' })

/**
 * The calendar server of one test, with its own folder for the data. It is empty, or a copy of `sample`.
 * `boards` names a false board of agents: see tests/board.py. `host` is the module of a program around the calendar.
 * With a `password` the page asks for it. `feedAddress`: where the feed server answers.
 */
export class Server {
  constructor({ port, now, zone, sample, boards, host, password, feedAddress }) {
    this.url = `http://127.0.0.1:${port}`
    this.complaints = ''
    this.options = { port, now, zone, sample, boards, host, password, feedAddress }
  }

  async start() {
    const { port, sample, boards, host, password } = this.options
    if (!this.folder) {
      this.folder = await newFolder()
      if (sample) await cp(sample, this.folder, { recursive: true })
      if (password) execFileSync(PYTHON, ['-c', SAVE_PASSWORD, this.folder, password], { cwd: PLUGIN })
    }
    const program = boards
      ? ['-m', 'tests.board', '--boards', boards]
      : ['-m', host || 'core.serve', '--no-reminders', ...(password ? [] : ['--no-login'])]
    const args = [...program, '--data', this.folder, '--port', String(port)]
    this.process = spawn(PYTHON, args, {
      cwd: PLUGIN,
      env: environmentOf(this.options),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    this.process.stderr.on('data', text => (this.complaints += text))
    this.ended = new Promise(resolve => this.process.once('exit', resolve))
    const firstLine = new Promise(resolve => createInterface(this.process.stdout).once('line', resolve))
    const failed = await Promise.race([firstLine.then(() => false), this.ended.then(() => true)])
    if (failed)
      throw new Error(
        `The server did not start. Is port ${port} free? CALENDAR_TEST_PORT names another one.\n${this.complaints}`,
      )
  }

  async kill() {
    this.process.kill('SIGKILL')
    await this.ended
  }

  /** Start again on the same data, for example on another day. */
  async restart(changes = {}) {
    await this.kill()
    Object.assign(this.options, changes)
    await this.start()
  }

  async stop() {
    await this.kill()
    await rm(this.folder, { recursive: true, force: true })
  }

  async api(method, address, body) {
    const answer = await fetch(`${this.url}/api${address}`, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: this.url },
      body: body && JSON.stringify(body),
    })
    const data = await answer.json()
    if (!answer.ok) throw new Error(`${method} ${address}: ${data.error}`)
    return data
  }

  /** Change the board of the agents from outside, as an agent does it. Only with `boards`. */
  async board(...call) {
    const answer = await fetch(`${this.url}/board`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(call),
    })
    return (await answer.json()).done
  }

  /** A tool call of an agent on the same data. `talk`: what the talk is about, for example "item:<id>". */
  agent(tool, args, talk = '') {
    const file = path.join(this.folder, 'data.db')
    const options = { cwd: PLUGIN, env: clockOf(this.options) }
    return JSON.parse(execFileSync(PYTHON, ['-c', TOOL_CALL, file, tool, JSON.stringify(args), talk], options))
  }

  /** Rounds of the copy in a false Google. tests/google_server.py has the steps. */
  google(...steps) {
    execFileSync(PYTHON, ['-m', 'tests.google_server', this.folder, ...steps], {
      cwd: PLUGIN,
      env: clockOf(this.options),
    })
  }

  /** One round of the program that sends the reminders. It does not block, because the test can be the one who receives them. */
  remind() {
    const args = ['-c', REMINDERS, path.join(this.folder, 'data.db')]
    return new Promise((resolve, reject) => {
      execFile(PYTHON, args, { cwd: PLUGIN, env: clockOf(this.options) }, error => (error ? reject(error) : resolve()))
    })
  }

  async add(title, more = {}) {
    return (await this.api('POST', '/item', { title, ...more })).item.id
  }

  async change(id, set, more = {}) {
    return this.api('PATCH', `/item/${id}`, { set, ...more })
  }

  item(id) {
    return this.api('GET', `/item/${id}`)
  }

  /** Settings, lists, places, habits: what the page asks for first. */
  state() {
    return this.api('GET', '/start')
  }

  async listId(name) {
    return (await this.state()).lists.find(list => list.name === name).id
  }

  async habitId(name) {
    return (await this.state()).habits.find(habit => habit.name === name).id
  }

  async tasks(query) {
    return (await this.api('POST', '/tasks', { query })).tasks
  }

  /** The blocks with this title, or all of them, from one day to the day before another one. */
  async blocks(title, from = '2026-12-21', to = '2026-12-28') {
    const { blocks } = await this.api('GET', `/range?from=${from}&to=${to}`)
    return title === undefined ? blocks : blocks.filter(block => block.title === title)
  }

  /** When the things with this title are, in words: see `when`. */
  async times(title, from, to) {
    return (await this.blocks(title, from, to)).map(when)
  }
}
