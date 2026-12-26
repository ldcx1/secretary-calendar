import { dayAndTimeText } from '../time.js'

const CARD = {
  triage: 'waits',
  todo: 'waits for another card',
  scheduled: 'is parked',
  ready: 'waits for a start',
  running: 'runs',
  blocked: 'waits for you',
  review: 'in review',
  done: 'done',
  stopped: 'stopped',
  archived: 'closed',
  gone: 'the card is gone',
}
const RUN = {
  running: 'runs',
  completed: 'done',
  success: 'done',
  review_requested: 'sent it to review',
  changes_requested: 'wants changes',
  blocked: 'stopped with a question',
  gave_up: 'gave up',
  timed_out: 'took too long',
  crashed: 'failed',
  failed: 'failed',
  spawn_failed: 'did not start',
  interrupted: 'was stopped',
  reclaimed: 'was stopped',
  stale: 'was stopped',
}
export const ASKS = { question: 'has a question', gave_up: 'gave up', review: 'wants your review' }
export const WORKS = ['ready', 'running', 'todo', 'triage', 'scheduled', 'review', 'blocked']
export const CAN_STOP = ['ready', 'running', 'todo', 'scheduled']

export const cardWords = work => {
  if (work.state === 'scheduled' && work.until) {
    return `starts ${dayAndTimeText(work.until)}`
  }
  return CARD[work.state] || work.state
}

export const runWords = card => {
  if (card.asks) {
    return ASKS[card.asks]
  }
  return card.state === 'scheduled' ? 'starts then' : RUN[card.state] || 'ended'
}

export const itemsStillWithAgent = (work, items) => {
  const isStoppable = card => !card.look && CAN_STOP.includes(card.state)
  return items.filter(item => work.some(card => card.id === item.id && isStoppable(card)))
}
