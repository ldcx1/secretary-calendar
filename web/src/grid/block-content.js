// style/blocks.css and `fit.js` leave out what has no room.
import { cardWords } from '../boards/states.js'
import { ageOf } from '../special/words.js'
import { fromToText, is12, timeText } from '../time.js'
import { button, element, icon } from './draw.js'
import { isInRows } from './views.js'

const HIGH = 5
const MOST_STEPS = 4 // more of them in one block is a list, not a calendar

const RING_ICONS = { done: 'check', wont: 'cross', skipped: 'cross' }
const ring = block => {
  const label = `${block.state === 'open' ? 'Done' : 'Not done'}: ${block.title}`
  const mark = RING_ICONS[block.state]
  return button(`ring ${block.kind}`, { tabindex: -1, 'aria-label': label }, mark && icon(mark))
}

const marksOf = block => {
  const marks = [
    block.conflict && icon('warning', 'ic warn'),
    block.wrong_place && icon('place', 'ic warn'),
    block.work && icon('agent'),
    block.priority === HIGH && block.kind !== 'habit' && icon('flag', 'ic flag'),
    block.repeat && icon('repeat', 'ic soft'),
  ].filter(Boolean)
  return marks.length > 0 && element('span', 'marks', ...marks)
}

const titleLine = (block, { ghost, sign }) => {
  const hasRing = (block.kind === 'task' || block.kind === 'habit') && !ghost
  const title = element('span', 'tt', `${sign || ''}${block.title}`)
  return element('span', 'top', hasRing && ring(block), title, marksOf(block))
}

// A narrow block shows only the start, and "1 of 3".
const timeLine = time => {
  const [start, end] = time.split('–')
  return element('span', 'tm', start, end && element('span', 'to', `–${end}`))
}

const stepsLine = ([done, all]) => element('span', 'tm n', `${done} of ${all}`, element('span', 'to', ' steps'))

// The lines with the class "n" are small: they come after the time, and go away first.
export const linesOf = (block, { time, sign, ghost, showsParent }) => {
  return [
    showsParent && block.parent && element('span', 'up', block.parent),
    titleLine(block, { ghost, sign }),
    time && timeLine(time),
    block.steps?.[1] && stepsLine(block.steps),
    block.work && time && element('span', 'tm n', icon('agent'), cardWords(block.work)),
  ].filter(Boolean)
}

export const stepLines = block => {
  const isOpen = block.state === 'open'
  const steps = isOpen && block.todo ? block.todo : []
  return steps.slice(0, MOST_STEPS).map(({ id, text }) => {
    const attributes = { tabindex: -1, 'data-step': id, 'aria-label': `Done: ${text}`, title: 'Done' }
    const line = element('span', 'st', button('tick', attributes, element('i')), element('span', '', text))
    line.dataset.all = steps.length
    return line
  })
}

const specialLine = ({ special, title }, { sign, count }) => {
  const age = ageOf(special)
  return element(
    'span',
    'top',
    element('i', 'em', special.icon),
    element('span', 'tt', `${sign || ''}${title}`),
    age && element('span', 'age', age),
    count && element('span', 'left', count),
  )
}

// The library writes the time also while a block is pulled: "15:30 – 16:00".
const timeOf = (block, textOfLibrary) => {
  if (block.all_day) {
    return null
  }
  if (!textOfLibrary) {
    return block.start && timeText(block.start)
  }
  if (!is12()) {
    return textOfLibrary
  }
  const [start, end] = textOfLibrary.split(/\s*[–-]\s*/)
  return end ? fromToText(start, end) : timeText(start)
}

export const blockContent = info => {
  const { block, ghost, sign, count, showsParent } = info.event.extendedProps
  if (!block) {
    return [element('span', 'tt', info.event.title || 'New')]
  }
  if (block.special) {
    return [specialLine(block, { sign, count })]
  }
  const hasSteps = !block.all_day && !ghost && !isInRows(info.view.type)
  const steps = hasSteps ? stepLines(block) : []
  return [...linesOf(block, { time: timeOf(block, info.timeText), sign, ghost, showsParent }), ...steps]
}
