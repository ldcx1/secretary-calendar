import { NoAnswer } from '../door.js'
import { isNoConnection } from './no-connection.js'
import { openBoard } from './pages.js'
import { host } from './sdk.js'
import { talk } from './talk.js'

const PLUGIN_IS_OFF =
  'This page is on, but the calendar does not run on the Hermes server. Switch it on there: ' +
  'hermes plugins enable secretary-calendar. Then start Hermes again.'

// Hermes puts the answer of the calendar as JSON into the text of its error.
const ANSWER_IN_ERROR = /"(?:detail|error)"\s*:\s*"((?:[^"\\]|\\.)*)"/

const STATUS_OF_ANSWER = /\b[45]\d\d: /

const wordsOf = error => {
  const message = error?.message || ''
  if (/Plugin not found/.test(message || error?.detail || '')) {
    return PLUGIN_IS_OFF
  }
  if (isNoConnection(error)) {
    return 'No connection to Hermes.'
  }
  const answer = ANSWER_IN_ERROR.exec(message)
  if (answer) {
    return JSON.parse(`"${answer[1]}"`)
  }
  return error?.detail || message || 'The calendar does not answer.'
}

export const askCalendar = (name, params) => host.request(`plugin.secretary-calendar.${name}`, params)

// Without a name, Hermes sends a request to the agent of the open chat. "current" is Hermes itself.
const toHermesItself = path => `${path}${path.includes('?') ? '&' : '?'}profile=current`

export const doorThroughHermes = ctx => {
  const send = async (method, path, body) => {
    try {
      return await ctx.rest(toHermesItself(path), method === 'GET' ? undefined : { method, body })
    } catch (error) {
      const hasAnswered = STATUS_OF_ANSWER.test(error?.message) && !isNoConnection(error)
      throw hasAnswered ? new Error(wordsOf(error)) : new NoAnswer(wordsOf(error))
    }
  }
  return {
    name: 'Hermes',
    can: { model: true, talk: true },
    themed: true,
    send,
    rpc: askCalendar,
    talk,
    board: openBoard,
    note: (title, body) => ctx.os?.notify?.({ title, body }),
    storage: { get: key => ctx.storage.get(key, null), set: (key, value) => ctx.storage.set(key, value) },
  }
}
