// For how long the places of a card count. These words stand at the same place in each card: below the places.
import { addDays, DAYS, weekday } from '../time.js'
import { Choice } from '../ui/button.jsx'

/** "This day", "Until a day" or "Each Monday". Without `hasUntil` the card has fields for its days already. */
export function HowLong({ days, value, onChange, hasUntil = true, isShort }) {
  const [first, ...others] = [...new Set(days.map(weekday))].map(number => DAYS[number])
  const options = [
    ['days', days.length === 1 ? 'This day' : 'These days'],
    hasUntil && ['until', 'Until a day'],
    ['weekly', others.length ? 'Each week' : `Each ${isShort ? first.slice(0, 3) : first}`],
  ].filter(Boolean)
  return <Choice label="How long" onChange={onChange} options={options} value={value} />
}

/** So many weeks from the first day on end at the last one of these days of the week. */
const lastDayAfter = (weeks, first, weekdays) => {
  let day = addDays(first, 7 * weeks - 1)
  while (!weekdays.includes(weekday(day)) && day > first) {
    day = addDays(day, -1)
  }
  return day
}

/** For a rhythm: some weeks, or always. `last`: the last day of now. */
export function Weeks({ numbers, first, last, weekdays, onLast, onAlways }) {
  return (
    <div aria-label="For how many weeks" className="chips-row" role="group">
      {numbers.map(weeks => {
        const end = lastDayAfter(weeks, first, weekdays)
        return (
          <button
            aria-label={weeks === 1 ? '1 week' : `${weeks} weeks`}
            aria-pressed={end === last}
            className="chip"
            key={weeks}
            onClick={() => onLast(end)}
            type="button"
          >
            {weeks}
          </button>
        )
      })}
      <span>weeks</span>
      <button className="chip" onClick={onAlways} type="button">
        Always
      </button>
    </div>
  )
}
