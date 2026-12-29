import { weekdaysText } from '../places/stay-words.js'
import { addDays, dayWithYear, length, timeText } from '../time.js'

const DAY_LENGTH = 10

const wholeDays = (start, end) => {
  const last = end ? addDays(end, -1) : start
  return last > start ? `${dayWithYear(start)} to ${dayWithYear(last)}` : dayWithYear(start)
}

export const spanWords = (start, end) => {
  if (!start) {
    return 'no time'
  }
  const day = start.slice(0, DAY_LENGTH)
  if (start === day) {
    return wholeDays(start, end)
  }
  const from = `${dayWithYear(day)}, ${timeText(start)}`
  if (!end) {
    return from
  }
  const isLongerThanADay = end > addDays(day, 1) + start.slice(DAY_LENGTH)
  const lastDay = isLongerThanADay ? `${dayWithYear(end.slice(0, DAY_LENGTH))}, ` : ''
  return `${from} to ${lastDay}${timeText(end)}`
}

/** Where the person will be, for how long and on which days of the week. */
export const stayWords = stay =>
  stay && [stay.title, spanWords(stay.start, stay.end), weekdaysText(stay.stored)].filter(Boolean).join(', ')

/** The names of what an edit changes, in the talk and beside its new values. */
export const FIELDS = {
  title: 'Title',
  steps: 'Steps',
  note: 'Note',
  minutes: 'Length',
  tags: 'Tags',
  priority: 'Priority',
  add_to_note: 'One more line in the note',
}

const PRIORITIES = { 0: 'none', 1: 'low', 3: 'medium', 5: 'high' }
const isEmpty = value => !value || value.length === 0

export const valueWords = (key, value) => {
  if (key === 'priority') {
    return PRIORITIES[value]
  }
  if (isEmpty(value)) {
    return 'none'
  }
  if (key === 'minutes') {
    return length(value)
  }
  if (key === 'steps') {
    return value.join(', ')
  }
  return key === 'tags' ? value.map(tag => `#${tag}`).join(' ') : value
}

const SIGNS = { add: 'New', done: 'Done', stay: 'Place' }
const SIGNS_OF_NEW = { event: 'New event', note: 'New note' }

export const signOf = line => SIGNS_OF_NEW[line.item?.kind] || SIGNS[line.do]

/** Where a new task goes: its list, the task above it, its length, tags and priority. */
export const placeWords = ({ item, parent, start }, lists) => {
  const list = lists.find(({ id }) => id === item.list_id)
  return [
    item.list_id !== 'inbox' && list?.name,
    parent && `part of “${parent}”`,
    !start && item.minutes && valueWords('minutes', item.minutes),
    item.tags && valueWords('tags', item.tags),
    item.priority && `priority ${valueWords('priority', item.priority)}`,
  ].filter(Boolean)
}

/** The day that a "done" closes, or the time that the task has. */
export const dayOfDone = ({ before, key }) => (key ? key.slice(0, DAY_LENGTH) : before.start)

export const cut = (text, letters) => (text.length > letters ? `${text.slice(0, letters).trimEnd()}…` : text)

const TITLES_IN_A_MESSAGE = 3
const LETTERS_OF_A_TITLE = 40

const subtasksAreDone = count => (count === 1 ? '1 subtask is done too' : `${count} subtasks are done too`)

const belowWords = titles => {
  const names = titles.slice(0, TITLES_IN_A_MESSAGE).map(title => cut(title, LETTERS_OF_A_TITLE))
  const more = titles.length - names.length
  return `${subtasksAreDone(titles.length)}: ${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}`
}

const countWords = ({ used }) => `${used} ${used === 1 ? 'change is' : 'changes are'} on the calendar`

/** The message after an answer. `words` say what happened when all of it was possible. */
export const wordsOfAnswer = words => answer => {
  const { below, failed, used } = answer
  const whatHappened = failed.length ? used > 0 && countWords(answer) : words || countWords(answer)
  const sentences = [
    whatHappened,
    below.length && belowWords(below),
    failed.length && `Not possible: ${failed.join('. ')}`,
  ]
  return sentences.filter(Boolean).join('. ')
}
