import { SlowField } from '../picker/slow-field.jsx'
import { TimeField } from '../picker/time-field.jsx'
import { Button } from '../ui/button.jsx'
import { DAY_ENDS } from './stay-words.js'

const MIDNIGHT = '00:00'
const USUAL_HOURS = ['09:00', '17:00']

// The end of a day is 24:00 for the calendar, and 00:00 on the clock.
const onClock = hour => (hour === DAY_ENDS ? MIDNIGHT : hour)
const endOf = hour => (hour === MIDNIGHT ? DAY_ENDS : hour)

/** `isSaved`: each change goes to the server, so it waits until the field rests. */
export function Hours({ hours, onChange, isSaved }) {
  if (!hours) {
    return (
      <button className="link" onClick={() => onChange(USUAL_HOURS)} type="button">
        Only some hours of the day
      </button>
    )
  }
  const HourField = isSaved ? SlowField : TimeField
  const [from, to] = hours
  const change = next => next[0] < next[1] && onChange(next)
  return (
    <div className="from-to hours">
      <HourField name="From this hour" onChange={hour => hour && change([hour, to])} value={from} />
      <span>to</span>
      <HourField name="Until this hour" onChange={hour => hour && change([from, endOf(hour)])} value={onClock(to)} />
      <Button icon="close" label="All of the day" onClick={() => onChange(null)} />
    </div>
  )
}
