import { useState } from 'react'
import { useApp } from '../app/context.js'
import { TimeField } from '../picker/time-field.jsx'
import { clockOf, minuteOf, MINUTES_OF_A_DAY } from '../time.js'

const NINE = 540
const CHOICES = [
  [14, '2 weeks before'],
  [7, '1 week before'],
  [3, '3 days before'],
  [1, '1 day before'],
  [0, 'On the day'],
]

// A reminder is a number of minutes before the midnight that begins the day. "1 day before, at 9:00" is 1440 - 540.
const minutesBefore = (days, minuteOfDay) => days * MINUTES_OF_A_DAY - minuteOfDay
const daysOf = reminder => Math.ceil(reminder / MINUTES_OF_A_DAY)
const minuteOfDayOf = reminder => daysOf(reminder) * MINUTES_OF_A_DAY - reminder

export function SpecialRemind({ value, type, onChange }) {
  const { start } = useApp()
  const reminders = value ?? start.special[type].remind
  const days = [...new Set(reminders.map(daysOf))]
  const [minute, setMinute] = useState(reminders.length ? minuteOfDayOf(reminders[0]) : NINE)

  const send = (chosen, at) => onChange(chosen.map(day => minutesBefore(day, at)))
  const toggle = day => send(days.includes(day) ? days.filter(other => other !== day) : [...days, day], minute)
  const changeHour = clock => {
    if (clock) {
      setMinute(minuteOf(clock))
      send(days, minuteOf(clock))
    }
  }
  return (
    <>
      <div className="field chips">
        <span>Reminders</span>
        <span className="quick">
          {CHOICES.map(([day, text]) => (
            <button
              aria-pressed={days.includes(day)}
              className="chip"
              key={day}
              onClick={() => toggle(day)}
              type="button"
            >
              {text}
            </button>
          ))}
        </span>
      </div>
      {days.length > 0 && <TimeField label="Hour of the reminders" onChange={changeHour} value={clockOf(minute)} />}
    </>
  )
}
