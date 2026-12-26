// On the board of Hermes: a card that belongs to a task with a time has a small label, "Thu 14:00". The board asks
// for it by the id of the card.
import { dayAndTimeText, setClock, setToday } from '../time.js'
import { askCalendar } from './door.js'
import { isBoardOpen } from './pages.js'
import { KANBAN_CARD_AREAS } from './sdk.js'

const LOOK_MS = 1000 // Hermes does not tell a plugin which page is open.
const ASK_MS = 30000

const readLinks = async () => {
  const { clock, today, links } = await askCalendar('links', {})
  setClock(clock)
  setToday(today)
  return links.filter(link => link.start && link.open)
}

const labelOf = link => ({
  label: dayAndTimeText(link.start),
  tone: 'neutral',
  tooltip: `In your calendar: ${link.title}`,
})

export const labelCardsOnBoard = ctx => {
  const area = KANBAN_CARD_AREAS?.badges
  if (!area) {
    return // This Hermes takes no labels.
  }
  let shownLinks = null
  let removeLabels = null
  let nextAsk = 0

  const show = links => {
    const labels = new Map(links.map(link => [link.card, labelOf(link)]))
    removeLabels = ctx.register({ id: 'badge', area, data: { decorate: card => labels.get(card.id) || null } })
  }
  const look = async () => {
    if (!isBoardOpen()) {
      nextAsk = 0
      return
    }
    if (document.hidden || Date.now() < nextAsk) {
      return
    }
    nextAsk = Date.now() + ASK_MS
    const links = await readLinks().catch(() => null)
    const text = JSON.stringify(links)
    if (links && text !== shownLinks) {
      shownLinks = text
      show(links)
    }
  }

  const timer = setInterval(look, LOOK_MS)
  ctx.onDispose(() => {
    clearInterval(timer)
    removeLabels?.()
  })
}
