// All that a yes in a talk writes, in words. When it is more than the card can show, the card has no "Accept".
import { cut, dayOfDone, FIELDS, placeWords, signOf, spanWords, stayWords, valueWords } from '../plan/words.js'

const MOST_LINES = 4
const MOST_LETTERS = 320 // of all lines together
const LETTERS_OF_A_CUT_LINE = 80

const time = (line, moved) => {
  switch (line.do) {
    case 'add': {
      const when = line.when?.[1] || (line.start ? spanWords(moved?.start || line.start, moved?.end || line.end) : '')
      return `${signOf(line)}, ${when || 'without a day'}`
    }
    case 'done':
      return [signOf(line), dayOfDone(line) && spanWords(dayOfDone(line))].filter(Boolean).join(', ')
    case 'place':
      return spanWords(moved?.start || line.start, moved?.end || line.end)
    case 'stay':
      return line.remove ? 'Place, as in the normal week' : `Place, ${stayWords({ ...line, title: '' })}`
    default:
      return ''
  }
}

const fieldWords = (name, value) => `${FIELDS[name]}: ${valueWords(name, value)}`

const wordsOfNew = (line, lists) => {
  const { checklist, note } = line.item
  const steps = checklist?.map(step => step.text)
  return [...placeWords(line, lists), steps && fieldWords('steps', steps), note && fieldWords('note', note)]
}

const wordsOfEdit = ({ key: day, set, when }) => {
  const names = Object.keys(FIELDS).filter(name => name in set)
  const fields = names.map(name => fieldWords(name, set[name]))
  return [when && `Day: ${when[1]}`, ...fields, day && 'on all days of the repeat']
}

const wordsOfDone = ({ below }) => [below && `Done too: ${below.map(task => task.title).join(', ')}`]

const WORDS = {
  add: wordsOfNew,
  edit: wordsOfEdit,
  done: wordsOfDone,
  order: ({ titles }) => [titles.join(', ')],
  place: () => [],
  stay: ({ before }) => [before && `Before: ${stayWords(before)}`],
}

// The old note goes, and the order has more tasks than the line has titles.
const hasMoreToSee = ({ before, ids, set, titles }) =>
  (set && 'note' in set && !!before.note) || (ids && ids.length > titles.length)

/** `lines` for the card: {id, color, warn, title, time, words}. `isAll` when the person sees all that a yes writes. */
export const cardOf = (lines, { lists, moved }) => {
  const shown = lines.slice(0, MOST_LINES).map(line => ({
    id: line.id,
    color: line.color || 'gray',
    warn: line.warn,
    title: line.title,
    time: time(line, moved[line.id]),
    words: WORDS[line.do](line, lists).filter(Boolean).join(' · '),
  }))
  const letters = shown.reduce((sum, { title, words }) => sum + title.length + words.length, 0)
  const isAll = shown.length === lines.length && letters <= MOST_LETTERS && !lines.some(hasMoreToSee)
  if (isAll) {
    return { isAll, lines: shown }
  }
  const short = text => cut(text, LETTERS_OF_A_CUT_LINE)
  return { isAll, lines: shown.map(line => ({ ...line, title: short(line.title), words: short(line.words) })) }
}
