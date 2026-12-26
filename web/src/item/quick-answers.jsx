import { useApp } from '../app/context.js'
import { addDays, length, timeText, weekday } from '../time.js'

const LENGTHS = [15, 30, 45, 60, 90, 120]

export function QuickAnswers({ draft, free, onTime, openLists }) {
  const { answer, change, hasNoTime, minutes, values } = draft
  if (!values.day) {
    return <Days onChoose={day => answer({ day })} />
  }
  if (openLists === 'length') {
    return <Lengths onChoose={chosen => change({ minutes: chosen })} value={minutes} />
  }
  const needsTime = !values.time && !hasNoTime
  if (free.length && (needsTime || openLists === 'time')) {
    return <FreeHours hours={free} onChoose={time => onTime({ time, noTime: false })} />
  }
  return null
}

function Days({ onChoose }) {
  const { now } = useApp()
  const today = now.slice(0, 10)
  const days = [
    [today, 'Today'],
    [addDays(today, 1), 'Tomorrow'],
    [addDays(today, 7 - weekday(today)), 'Next Monday'],
  ]
  return (
    <div className="quick">
      {days.map(([day, name]) => (
        <button className="chip" key={name} onClick={() => onChoose(day)} type="button">
          {name}
        </button>
      ))}
    </div>
  )
}

const FreeHours = ({ hours, onChoose }) => (
  <div className="quick">
    <span className="label">Free</span>
    {hours.map(time => (
      <button
        className="chip free"
        key={time}
        onClick={() => onChoose(time)}
        title={`Free at ${timeText(time)}`}
        type="button"
      >
        {timeText(time)}
      </button>
    ))}
  </div>
)

const Lengths = ({ value, onChoose }) => (
  <div className="quick">
    {LENGTHS.map(minutes => (
      <button
        aria-pressed={value === minutes}
        className="chip"
        key={minutes}
        onClick={() => onChoose(minutes)}
        type="button"
      >
        {length(minutes)}
      </button>
    ))}
  </div>
)
