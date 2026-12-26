// The range of the weeks before is no goal, so it has no good and no bad colour.
import { useApp } from '../app/context.js'
import { addDays, DAYS, weekday } from '../time.js'
import { MEASURES, timeWords } from './words.js'

const NAMES = { focus: 'Focus', tasks: 'Tasks done', habits: 'Habits done' }

const wordsOf = (measure, amount) => (measure === 'focus' ? timeWords(amount) : amount)

const usualWords = (measure, { low, high }) => {
  if (low === null) {
    return ''
  }
  if (low === high) {
    return `usually ${wordsOf(measure, low)}`
  }
  if (measure === 'focus' && low >= 60) {
    return `usually ${Math.round(low / 60)} to ${Math.round(high / 60)} h`
  }
  return `usually ${wordsOf(measure, low)} to ${wordsOf(measure, high)}`
}

export function ThisWeek({ data, behind }) {
  const { now } = useApp()
  const hasUsual = Object.values(data.usual).some(({ low }) => low !== null)
  const today = DAYS[weekday(now.slice(0, 10))]
  const open = measure => behind(`${NAMES[measure]} this week`, { measure, from: data.week, to: addDays(data.week, 7) })
  return (
    <section aria-label="This week" className="usual">
      <h3>
        This week
        <small>{hasUsual ? `and what is usual by ${today}` : ''}</small>
      </h3>
      {MEASURES.map(([measure]) => (
        <Amount key={measure} measure={measure} onOpen={() => open(measure)} week={data.usual[measure]} />
      ))}
    </section>
  )
}

const Amount = ({ measure, week, onOpen }) => {
  const most = Math.max(week.now, ...week.weeks, 1) * 1.08 // some space after the largest one
  const share = amount => (amount / most) * 100
  const amount = wordsOf(measure, week.now)
  const usual = usualWords(measure, week)
  const later = week.weeks.length ? 'After 4 weeks: what is usual' : 'Your first week'
  return (
    <button aria-label={`${NAMES[measure]}: ${amount}${usual ? `, ${usual}` : ''}`} onClick={onOpen} type="button">
      <span>{NAMES[measure]}</span>
      <b>{amount}</b>
      <i className="range">
        {week.low !== null && (
          <i
            className="band"
            style={{ left: `${share(week.low)}%`, width: `max(8px, ${share(week.high - week.low)}%)` }}
          />
        )}
        <i className="dot-now" style={{ left: `${share(week.now)}%` }} />
      </i>
      <small>{usual || later}</small>
    </button>
  )
}
