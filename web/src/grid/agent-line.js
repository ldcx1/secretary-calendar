import { agentName } from '../agent-name.js'
import { lineMore, lineWords } from '../boards/lines.js'
import { addMinutes, dayShort, minutesBetween, timeText } from '../time.js'
import { button, element, icon } from './draw.js'
import { hold } from './hold.js'

const MINUTES_OF_A_START = 30

const HALF_AN_HOUR_HIGH = 28 // pixels
const ROW_HIGH = 15 // pixels
const rowsOf = line => {
  const pixels = (minutesBetween(line.start, line.end) * HALF_AN_HOUR_HIGH) / 30
  return Math.max(1, Math.floor((pixels - 3) / ROW_HIGH))
}

const labelOf = (line, canMove) => {
  const [first] = line.cards
  const kind = line.plan ? 'Planned start' : 'Agents'
  const until = line.live ? ' until now' : ''
  const help = canMove ? '. Pull it to another hour' : ''
  const words = `${lineWords(line)}, ${lineMore(line)}`
  return `${kind}: ${words}, ${dayShort(line.start)}, ${timeText(first.start)}${until}${help}`
}

const openWithClick = (node, open) => {
  node.addEventListener('mousedown', event => event.stopPropagation(), { passive: true })
  node.addEventListener('touchstart', event => event.stopPropagation(), { passive: true })
  node.addEventListener('click', event => {
    event.stopPropagation()
    open()
  })
}

const moveWithPull = (node, line, open, latest) => {
  const [card] = line.cards
  const block = { start: card.start, end: addMinutes(card.start, MINUTES_OF_A_START) }
  const showHint = to => {
    const isOver = to?.start <= latest().now
    const words = to && `${agentName(card.agent)} starts ${dayShort(to.start)}, ${timeText(to.start)}`
    latest().onHint(words && isOver ? `${words}. That is over` : words, isOver)
  }
  const onMove = (to, more) => latest().onLater(line, to, more)
  hold(node, { block, start: line.start, end: line.end }, { onOpen: open, onHint: showHint, onMove })
}

export const agentLine = (line, latest) => {
  const canMove = line.plan && line.cards.length === 1
  const text = element('span', 'tx', element('b', '', lineWords(line)), ` · ${lineMore(line)}`)
  const node = button('rb', { title: `${lineWords(line)}, ${lineMore(line)}` }, icon('agent'), text)
  node.style.setProperty('--rows', rowsOf(line))
  node.setAttribute('aria-label', labelOf(line, canMove))

  const open = () => {
    const { app } = latest()
    app.setOpen({ is: 'cards', at: app.where(node), cards: line.cards })
  }
  if (canMove) {
    moveWithPull(node, line, open, latest)
  } else {
    openWithClick(node, open)
  }
  return node
}
