import { agentName } from '../agent-name.js'
import { cardWords } from '../boards/states.js'
import { ageOf, typeName, withCapital } from '../special/words.js'
import { timeText } from '../time.js'

const KINDS = { task: 'Task', event: 'Event', habit: 'Habit', layer: 'Date' }
const STATES = { done: 'done', wont: 'will not be done', skipped: 'skipped' }

const stepWords = ({ steps }) => (steps?.[1] ? `${steps[0]} of ${steps[1]} steps` : null)
const agentWords = work => `${agentName(work.agent)}: ${cardWords(work)}`

const join = words => words.filter(Boolean).join(', ')

const specialWords = ({ special, title }, count) =>
  join([typeName(special.type), title, ageOf(special), special.at && `at ${timeText(special.at)}`, count])

const timeWords = block =>
  block.all_day || !block.start ? 'the whole day' : `${timeText(block.start)} to ${timeText(block.end)}`

const signsOf = block => [
  block.conflict && 'overlaps with something else',
  block.wrong_place && 'not at the place where you are then',
  block.work && agentWords(block.work),
  block.priority === 5 && block.kind !== 'habit' && 'high priority',
  block.repeat && 'repeats',
]

/** What the small pictures in a block mean. The mouse shows it. */
export const signWords = block => {
  const words = join(signsOf(block))
  return words && withCapital(words)
}

export const blockWords = (block, count) => {
  if (block.kind === 'special') {
    return specialWords(block, count)
  }
  return join([
    KINDS[block.kind],
    block.title,
    block.parent && `part of ${block.parent}`,
    timeWords(block),
    block.frame && 'other things may be inside',
    stepWords(block),
    STATES[block.state],
    ...signsOf(block),
  ])
}
