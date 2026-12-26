// In the views with hours each one is a line. What would lie on another line becomes one line with it: "6 runs".
// A line is as wide as the day where the owner has nothing. Beside a thing of the owner only its robot stands at the edge.
import { agentName } from '../agent-name.js'
import { addDays, addMinutes, compareText, timeText } from '../time.js'
import { runWords } from './states.js'

const LEAST_FOR_TEXT = 17 // minutes: so high is a line that you can read
const START_LENGTH = 30

const byStart = (a, b) => compareText(a.start, b.start)
const dayOf = wall => wall.slice(0, 10)
const midnightAfter = wall => `${addDays(dayOf(wall), 1)}T00:00`

const pieceForEachDay = (card, end) => {
  const pieces = []
  for (let start = card.start; start < end; start = midnightAfter(start)) {
    const midnight = midnightAfter(start)
    pieces.push({ card, start, end: end < midnight ? end : midnight })
  }
  return pieces
}
const piecesOfRun = (run, now) => {
  const soFar = now > run.start ? now : addMinutes(run.start, 1)
  return pieceForEachDay(run, run.end || soFar)
}
const piecesOfStart = card => pieceForEachDay(card, addMinutes(card.start, 1))

const joinToLines = (pieces, least, plan) => {
  const lines = []
  for (const { card, ...piece } of pieces) {
    const midnight = midnightAfter(piece.start)
    const latest = addMinutes(midnight, -least) // a line does not go into the next day
    const start = addMinutes(piece.start, least) > midnight ? latest : piece.start
    const leastEnd = addMinutes(start, least)
    const end = piece.end > leastEnd ? piece.end : leastEnd
    const live = !plan && !card.end
    const last = lines.at(-1)
    if (last && dayOf(start) === dayOf(last.start) && start < last.end) {
      last.cards.push(card)
      last.end = end > last.end ? end : last.end
      last.live ||= live
    } else {
      lines.push({ id: `${plan ? 's' : 'r'}:${card.id}:${piece.start}`, cards: [card], start, end, plan, live })
    }
  }
  return lines
}

export const linesOfAgents = (agentBoards, blocks, now) => {
  if (!agentBoards?.on) {
    return []
  }
  const runs = agentBoards.runs.flatMap(run => piecesOfRun(run, now)).sort(byStart)
  const starts = agentBoards.starts.flatMap(piecesOfStart).sort(byStart)
  const lines = [...joinToLines(runs, LEAST_FOR_TEXT, false), ...joinToLines(starts, START_LENGTH, true)]
  const ofOwner = blocks.filter(block => block.start && !block.all_day && block.kind !== 'layer')
  const isBesideOwner = line => ofOwner.some(block => block.start < line.end && line.start < block.end)
  return lines.map(line => ({ ...line, slim: isBesideOwner(line) }))
}

export const lineWords = ({ cards, plan }) =>
  cards.length > 1 ? `${cards.length} ${plan ? 'planned starts' : 'runs'}` : cards[0].title

export const lineMore = ({ cards, plan, live }) => {
  if (cards.length > 1) {
    const agents = [...new Set(cards.map(card => agentName(card.agent)))]
    return agents.slice(0, 2).join(', ') + (live ? ', one runs' : '')
  }
  const [card] = cards
  return `${agentName(card.agent)}, ${plan ? `starts ${timeText(card.start)}` : runWords(card)}`
}

export const cardsOfDay = (agentBoards, day) => {
  if (!agentBoards?.on) {
    return []
  }
  const runs = agentBoards.runs.filter(run => dayOf(run.start) <= day && dayOf(run.end || run.start) >= day)
  const starts = agentBoards.starts.filter(card => dayOf(card.start) === day)
  return [...runs, ...starts]
}

export const dayWords = cards => {
  const starts = cards.filter(card => card.state === 'scheduled').length
  const runs = cards.length - starts
  const words = []
  if (runs) {
    words.push(`${runs} ${runs === 1 ? 'run' : 'runs'} of agents`)
  }
  if (starts) {
    words.push(`${starts} planned ${starts === 1 ? 'start' : 'starts'}`)
  }
  return words.join(', ')
}
