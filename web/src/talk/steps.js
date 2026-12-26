import { hostAtStart } from '../agent-name.js'
import { door } from '../door.js'
import { noModel, wasCut, wordsOf } from './words.js'

// The host is the program around the calendar, for example Hermes. It keeps the words of a talk.
//
// step:    "opens": the page reads the talk from the host. You can write, and not send.
//          "works": the agent answers, or the host is away and the page looks until it is back.
//          "waits": for your next question.
// row:     the talk as the calendar knows it: title, kind, start, end, agent, session. No session: no question yet.
// said:    {who: "you" or "agent", text}, or {note: true, text} for a proposal that you answered.
// live:    the answer that comes now, word by word.
// trouble: {text}, and one of these:
//          again:    the question that you can ask once more.
//          lost:     how the host names a question whose end it does not know. It must be settled before you ask again.
//          isThere:  you can go on only in the chat of the host.
//          away:     the host does not answer. This goes away when it is back.
//          end:      there is no talk, so there is no field for a question.
export const FRESH = {
  step: 'opens',
  row: null,
  said: [],
  live: '',
  doing: '',
  slow: false,
  trouble: null,
  asked: '',
  stopped: false,
  deleting: false,
}

const hostStopped = () => `${hostAtStart()} stopped before the answer came.`

export const asked = (talk, question) => {
  const last = talk.said.at(-1)
  const isThere = last?.who === 'you' && last.text === question
  return {
    ...talk,
    step: 'works',
    said: isThere ? talk.said : [...talk.said, { who: 'you', text: question }],
    live: '',
    trouble: null,
    asked: question,
    stopped: false,
  }
}

export const notSent = (talk, question, why, isInField) => {
  if (!isInField) {
    return { ...talk, step: 'waits', trouble: { text: why, again: question } }
  }
  const mine = talk.said.findLastIndex(words => words.who === 'you' && words.text === question)
  return { ...talk, step: 'waits', said: talk.said.filter((_, n) => n !== mine), trouble: { text: why } }
}

export const away = talk => ({
  ...talk,
  step: 'works',
  trouble: { away: true, text: `${hostAtStart()} does not answer. The talk comes back with it.` },
})

export const notOpened = (talk, why) => ({ ...talk, step: 'waits', trouble: { text: why, end: true } })

export const deletedThere = talk => ({
  ...talk,
  step: 'waits',
  trouble: { text: `This talk was deleted in ${door.name}. A new one starts with your question.` },
})

export const notDeleted = (talk, why) => ({
  ...talk,
  deleting: false,
  trouble: { text: `${hostAtStart()} did not delete the talk: ${why}` },
})

export const withNote = (talk, text) => ({ ...talk, said: [...talk.said, { note: true, text }] })

export const slow = talk => (talk.slow ? talk : { ...talk, slow: true })
export const heard = talk => (talk.slow ? { ...talk, slow: false } : talk)

const whyNoAnswer = (talk, messages) => {
  if (talk.stopped) {
    return 'You stopped it.'
  }
  return wasCut(messages) ? hostStopped() : 'There is no answer to this question.'
}

const troubleAfterReading = (talk, { messages, works, lost, last }) => {
  if (lost) {
    return { text: hostStopped(), again: lost.text, lost }
  }
  const before = talk.trouble?.away ? null : talk.trouble
  if (before || works || last?.who !== 'you') {
    return before
  }
  return { text: whyNoAnswer(talk, messages), again: last.text }
}

const timesAsked = (question, words) => words.filter(w => w.who === 'you' && w.text === question.text).length

// The talk as the host has it. That is the truth after each answer, after a break, and when you come back.
// Only your last question can be missing there: it is on its way, or you stopped it before the host kept it.
export const asHostHasIt = (talk, { messages, running, pending }) => {
  const words = wordsOf(messages)
  const questions = pending || []
  const lost = questions.find(question => question.status === 'unknown')
  const isOpen = questions.some(question => ['queued', 'started'].includes(question.status))
  const works = !lost && !!(running || isOpen)

  const mine = talk.said.at(-1)
  const isOnlyHere = mine?.who === 'you' && timesAsked(mine, talk.said) > timesAsked(mine, words)
  const said = isOnlyHere && (works || talk.stopped) ? [...words, mine] : words
  return {
    ...talk,
    step: works ? 'works' : 'waits',
    said: [...said, ...talk.said.filter(w => w.note)],
    live: works ? talk.live : '',
    trouble: troubleAfterReading(talk, { messages, works, lost, last: said.at(-1) }),
  }
}

const spoke = (talk, { text }) => {
  if (text) {
    return { ...talk, doing: '', live: talk.live + text }
  }
  const isNewPart = !talk.live || talk.live.endsWith('\n\n')
  return isNewPart ? talk : { ...talk, live: talk.live + '\n\n' }
}
const usesTool = (talk, { name, args }) => {
  const tool = name === 'tool_call' ? args?.name || '' : name
  return { ...talk, doing: /^calendar_/.test(tool) ? 'Looks into the calendar' : 'Uses a tool' }
}
const asksYou = talk => ({
  ...talk,
  trouble: { text: `It asks you something. Answer in the chat of ${door.name}.`, isThere: true },
})
const finished = (talk, { status, error, warning, text }) => {
  const trouble = status === 'error' ? { text: noModel(error || warning || text), again: talk.asked } : talk.trouble
  return { ...talk, doing: '', trouble }
}

export const EVENTS = {
  'message.start': talk => ({ ...talk, step: 'works', trouble: null }),
  'message.delta': spoke,
  'message.complete': finished,
  'tool.start': usesTool,
  'tool.complete': talk => ({ ...talk, doing: '' }),
  'approval.request': asksYou,
  'clarify.request': asksYou,
  error: (talk, { message }) => ({ ...talk, trouble: { text: noModel(message) } }),
}
