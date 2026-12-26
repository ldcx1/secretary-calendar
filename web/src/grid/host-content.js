import { fromToText, minutesBetween } from '../time.js'
import { linesOf, stepLines } from './block-content.js'
import { blockWords, signWords } from './block-words.js'
import { element } from './draw.js'
import { hold } from './hold.js'
import { pressedPart } from './pressed.js'

const percent = part => `${part * 100}%`

const sizeClass = free => {
  if (!free) {
    return 'strip'
  }
  const minutes = minutesBetween(...free)
  if (minutes < 45) {
    return 'low'
  }
  return minutes < 60 ? 'one' : ''
}

const titleOf = ({ block, things }, lines) => {
  const inside = things.length ? `, ${things.length} ${things.length === 1 ? 'thing' : 'things'} inside` : ''
  const title = element('span', 'hh', ...lines)
  title.tabIndex = 0
  title.dataset.id = block.id
  title.setAttribute('role', 'button')
  title.setAttribute('aria-label', blockWords(block) + inside)
  return title
}

const openWithKeys = (title, open) =>
  title.addEventListener('keydown', event => {
    if (event.target === title && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      event.stopPropagation()
      open(event)
    }
  })

// A click on a tick is no click on the frame.
const openWithTicks = (steps, open) => {
  for (const step of steps) {
    step.addEventListener('mousedown', event => event.stopPropagation())
    step.addEventListener('click', event => {
      if (event.target.closest('.tick')) {
        event.stopPropagation()
        open(event)
      }
    })
  }
}

export const hostContent = (host, { ghost, line, sign }, { latest, fitSoon, showHint }) => {
  const { block, start, end, free } = host
  const minutes = minutesBetween(start, end)
  const lines = linesOf(block, { time: fromToText(block.start, block.end), sign, ghost, showsParent: !!free })
  const isSmall = node => node.matches('.n')
  const titleLines = lines.filter(node => !isSmall(node))
  const steps = free && !ghost ? stepLines(block) : []

  const title = titleOf(host, titleLines)
  const head = element('span', `fh ${sizeClass(free)}`, title, ...lines.filter(isSmall), ...steps)
  head.dataset.signs = signWords(block)
  head.style.top = free ? percent(minutesBetween(start, free[0]) / minutes) : 0
  head.style.height = free ? percent(minutesBetween(...free) / minutes) : '100%'

  const open = event => latest().onOpen(block, title, { ghost, ...pressedPart(event) })
  const onHint = to => {
    if (to) {
      showHint(block, { ...to, all_day: false }, other => other.id === block.id)
    } else {
      latest().onHint(null)
    }
  }
  const onMove = (to, more) => latest().onMove({ block, ghost, line }, to, more)
  hold(title, host, { onOpen: open, onHint, onMove })
  openWithKeys(title, open)
  openWithTicks(steps, open)

  const canChangeEnd = !ghost && end === block.end && !latest().app.narrow
  const grip = canChangeEnd ? element('span', 'fe') : null
  if (grip) {
    hold(grip, host, { bottom: true, onOpen: () => {}, onHint, onMove })
  }
  fitSoon()
  return [head, grip].filter(Boolean)
}
