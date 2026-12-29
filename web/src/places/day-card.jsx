import { useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get, put } from '../door.js'
import { DayField } from '../picker/day-field.jsx'
import { addDays, dayLong, otherYear, weekday } from '../time.js'
import { Button } from '../ui/button.jsx'
import { HoursOfDay } from './hours-of-day.jsx'
import { HowLong, Weeks } from './how-long.jsx'
import { NO_PLACE, NOT_SAID, partsInOrder } from './parts.jsx'
import { placeText } from './place-of-day.js'
import { AWAY, daysText, weekdayWords } from './stay-words.js'
import { weekOfDays, weekOfTheseDays } from './weeks.js'

const WEEKS = [2, 3, 4]

const whyWords = (info, days) => {
  if (info?.own) {
    return days.length === 1 ? 'Only this day differs' : 'These days differ'
  }
  return info?.stay ? 'As the days around it' : 'As in the normal week'
}

/** The card of one day, or of some days that differ in the same way. */
export function DayCard({ days }) {
  const { act, arranging, places } = useApp()
  const [howLong, setHowLong] = useState('days')
  const [first, last] = [days[0], days.at(-1)]
  const answer = useAnswer(() => get('/range', { from: first, to: addDays(first, 1) }), first)
  if (!answer) {
    return null
  }
  const info = answer.places[first]
  const parts = info?.parts.length ? info.parts : NO_PLACE
  const words = placeText(info, places) || AWAY
  const weekdays = [...new Set(days.map(weekday))].sort()

  const makeStay = async (fields, message) => {
    const made = await act(() => put('/stay', { first, clear: days, ...fields }), message)
    if (made) {
      arranging.show({ chosen: { stay: made.stay.id } })
    }
  }
  const setLast = next => makeStay({ last: next, week: weekOfDays(parts) }, `${words}: ${daysText(first, next)}`)
  const repeat = next =>
    makeStay(
      { last: next, week: weekOfTheseDays(days, parts) },
      `${words}: ${weekdayWords(weekdays)}, ${daysText(first, next)}`,
    )
  const change = next => arranging.changeDays(days, partsInOrder(next))
  const backToOthers = () => {
    arranging.show({})
    act(() => put('/places', { days, parts: null }), `${daysText(first, last)}: as before`)
  }
  return (
    <section aria-label={daysText(first, last)} className="card-of-places">
      <header>
        <h3 className="gap">{days.length === 1 ? dayLong(first) + otherYear(first) : daysText(first, last)}</h3>
        {info?.own && <Button icon="trash" label="Remove" onClick={backToOthers} />}
        <Button icon="close" label="Close" onClick={() => arranging.show({})} />
      </header>
      <p className="quiet">{whyWords(info, days)}</p>
      <HoursOfDay nowhere={info ? AWAY : NOT_SAID} onChange={change} parts={parts} />
      <HowLong days={days} isShort onChange={setHowLong} value={howLong} />
      {howLong === 'until' && (
        <div className="until">
          <span>Until</span>
          <DayField min={first} name="Last day" onChange={setLast} value={last} />
        </div>
      )}
      {howLong === 'weekly' && (
        <Weeks
          first={first}
          last={last}
          numbers={WEEKS}
          onAlways={() => arranging.makeDaysAlways(days, partsInOrder(parts), words)}
          onLast={repeat}
          weekdays={weekdays}
        />
      )}
    </section>
  )
}
