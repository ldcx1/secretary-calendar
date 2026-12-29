import { agentName } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { door } from '../door.js'
import { DayField } from '../picker/day-field.jsx'
import { TimeField } from '../picker/time-field.jsx'
import { addDays, dayShort, timeText } from '../time.js'
import { Field } from '../ui/field.jsx'

const NIGHT = '02:00'
const MORNING = '06:00'

const dayOfNextNight = now => {
  const today = now.slice(0, 10)
  return now.slice(11) < NIGHT ? today : addDays(today, 1)
}

export function StartFields({ startAt, onChange }) {
  const { can, now } = useApp()
  const chooseWhen = e => onChange(e.target.value ? { day: dayOfNextNight(now), time: NIGHT } : null)
  return (
    <>
      <Field hint={can.later ? null : `The board of ${door.name} cannot start a card at a time`} label="It starts">
        <select disabled={!can.later} onChange={chooseWhen} value={startAt ? 'at' : ''}>
          <option value="">now</option>
          <option value="at">at a time</option>
        </select>
      </Field>
      {startAt && (
        <>
          <DayField
            label="Day"
            min={now.slice(0, 10)}
            onChange={day => onChange({ ...startAt, day })}
            value={startAt.day}
          />
          <TimeField
            label="Time"
            openAt={NIGHT}
            onChange={time => onChange({ ...startAt, time })}
            value={startAt.time}
          />
        </>
      )}
    </>
  )
}

const dayInWords = ({ day, time }, now) => {
  if (day === now.slice(0, 10)) {
    return 'today'
  }
  return day === dayOfNextNight(now) && time < MORNING ? 'tonight' : dayShort(day)
}

export function StartWords({ startAt, agent }) {
  const { now } = useApp()
  return (
    <p className="quiet">
      {agentName(agent)} starts {dayInWords(startAt, now)} at {timeText(startAt.time)}. You can pull the start to
      another hour in the calendar.
    </p>
  )
}
