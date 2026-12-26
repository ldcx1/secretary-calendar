// The page shows your words and the ones of the agent, not its tools and not its thoughts.
import { door } from '../door.js'

// Hermes writes such a line in the place of an answer that was cut.
const CUT = /^[ \t]*(Operation interrupted\b|Gateway (restarting|shutting down):)[^\n]*/gim
// "failed_turn" is a note of Hermes, and no answer.
const NOT_FOR_THE_PERSON = ['hidden', 'failed_turn']

const textOf = message => {
  const content = typeof message.content === 'string' ? message.content : ''
  return (message.text ?? content).trim()
}
const isShown = message =>
  ['user', 'assistant'].includes(message.role) && !NOT_FOR_THE_PERSON.includes(message.display_kind)

const asSaid = message =>
  message.role === 'user'
    ? { who: 'you', text: textOf(message) }
    : { who: 'agent', text: textOf(message).replace(CUT, '').trim() }

// After a break the page asks the same question again. It stands there one time.
const isAskedAgain = (words, next) => words.who === 'you' && next?.who === 'you' && next.text === words.text

export const wordsOf = messages =>
  (messages || [])
    .filter(isShown)
    .map(asSaid)
    .filter(words => words.text)
    .filter((words, n, all) => !isAskedAgain(words, all[n + 1]))

export const wasCut = messages => {
  const answer = (messages || []).findLast(message => message.role === 'assistant')
  return !!answer && textOf(answer).search(CUT) >= 0
}

export const isGone = error => /not_found|not found/i.test(`${error?.data?.reason || ''} ${error?.message || ''}`)

// The reason is in the words of the model. The person needs to know what to do.
export const noModel = why => {
  const reason = why ? `: ${String(why).replace(/\s+/g, ' ').slice(0, 160)}` : ''
  return (
    `No answer from the model${reason}. Look at the model in the settings of ${door.name}. ` +
    'The calendar works without one.'
  )
}
