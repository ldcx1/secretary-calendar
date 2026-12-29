import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get, post, put } from '../door.js'
import { DayField } from '../picker/day-field.jsx'
import { addDays, DAYS, weekday } from '../time.js'
import { Button } from '../ui/button.jsx'
import { TextLine } from '../ui/field.jsx'
import { Hours } from './hours.jsx'
import { LONGEST_NAME } from './normal-week.jsx'
import { PlaceSelect } from './place-select.jsx'
import { daysText, nameOfPlace, nameOfStay, runsOfDays } from './stay-words.js'

const WEEKS = [1, 2, 3, 4]
const LETTERS_OF_A_DAY = 2

const weekdaysOf = ({ week }) => week.flatMap((parts, number) => (parts ? [number] : []))

const lastDayAfter = ({ first, week }, weeks) => {
  let day = addDays(first, 7 * weeks - 1)
  while (!week[weekday(day)] && day > first) {
    day = addDays(day, -1)
  }
  return day
}

/** From this week on, always. The days that the stay does not have keep their places. */
const makeNormal = async stay => {
  const { days } = await get('/week', { day: stay.first })
  return put('/week', { days: days.map((parts, n) => stay.week[n] ?? parts), since: stay.first, stay: stay.id })
}

function Weekdays({ stay, onChange }) {
  const { first_day: firstDay } = useApp().start.settings
  const chosen = weekdaysOf(stay)
  const numbers = DAYS.map((_, n) => (firstDay + n) % 7)
  const toggle = number => {
    const next = chosen.includes(number) ? chosen.filter(other => other !== number) : [...chosen, number].sort()
    if (next.length) {
      onChange(next)
    }
  }
  return (
    <div aria-label="On these days of the week" className="days small" role="group">
      {numbers.map(number => (
        <button
          aria-label={DAYS[number]}
          aria-pressed={chosen.includes(number)}
          key={number}
          onClick={() => toggle(number)}
          type="button"
        >
          {DAYS[number].slice(0, LETTERS_OF_A_DAY)}
        </button>
      ))}
    </div>
  )
}

function HowLong({ stay, onChange }) {
  const { act, arranging, places } = useApp()
  const always = () => {
    arranging.show({})
    act(() => makeNormal(stay), `${nameOfStay(stay, places)}: in each week from now on`)
  }
  return (
    <div aria-label="How long" className="chips-row" role="group">
      {WEEKS.map(weeks => (
        <button
          aria-label={weeks === 1 ? '1 week' : `${weeks} weeks`}
          aria-pressed={lastDayAfter(stay, weeks) === stay.last}
          className="chip"
          key={weeks}
          onClick={() => onChange(lastDayAfter(stay, weeks))}
          type="button"
        >
          {weeks}
        </button>
      ))}
      <span>weeks</span>
      <button className="chip" onClick={always} type="button">
        Always
      </button>
    </div>
  )
}

function WhatIsInside({ answer, onTakeIn }) {
  const { arranging, places } = useApp()
  const { days, on_top: onTop } = answer
  return (
    <>
      {runsOfDays(days).map(run => (
        <li key={run.days[0]}>
          <span>
            {daysText(run.days[0], run.days.at(-1))} {run.days.length === 1 ? 'keeps its' : 'keep their'} own places
          </span>
          <button className="link" onClick={() => onTakeIn(run.days)} type="button">
            Take in
          </button>
        </li>
      ))}
      {onTop.map(stay => (
        <li key={stay.id}>
          <span>
            {nameOfStay(stay, places)} lies on it, {daysText(stay.first, stay.last)}
          </span>
          <button className="link" onClick={() => arranging.show({ chosen: { stay: stay.id } })} type="button">
            Show
          </button>
        </li>
      ))}
    </>
  )
}

const FEW = 3

function WhatIsElsewhere({ stay, entries }) {
  const { act, openBlock, places } = useApp()
  const [showsAll, setShowsAll] = useState(false)
  const skip = ({ owner, title }) =>
    act(() => post(`/stay/${stay.id}/skip`, { habit: owner.split(':')[1] }), `${title}: skipped on these days`)
  const whenOf = ({ starts }) =>
    starts.length === 1 ? daysText(starts[0].slice(0, 10), starts[0].slice(0, 10)) : `${starts.length} times`
  return (
    <>
      {(showsAll ? entries : entries.slice(0, FEW)).map(entry => (
        <li key={entry.owner}>
          <span>
            {entry.title} needs {entry.places.map(id => nameOfPlace(places, id)).join(' or ')}, {whenOf(entry)}
          </span>
          {entry.kind === 'habit' ? (
            <button aria-label={`Skip ${entry.title}`} className="link" onClick={() => skip(entry)} type="button">
              Skip
            </button>
          ) : (
            <button
              aria-label={`Open ${entry.title}`}
              className="link"
              onClick={e => openBlock({ ...entry, key: entry.keys[0], start: entry.starts[0] }, e.currentTarget)}
              type="button"
            >
              Open
            </button>
          )}
        </li>
      ))}
      {entries.length > FEW && !showsAll && (
        <li>
          <button className="link" onClick={() => setShowsAll(true)} type="button">
            {entries.length - FEW} more
          </button>
        </li>
      )}
    </>
  )
}

function Fields({ stay, change }) {
  const { places } = useApp()
  const isPartOfTheWeek = weekdaysOf(stay).length < 7
  const isRhythm = !!stay.hours || isPartOfTheWeek
  const sayDays = (first, last) => `${nameOfStay(stay, places)}: ${daysText(first, last)}`
  const setFirst = first => {
    const last = first > stay.last ? first : stay.last
    change({ first, last }, sayDays(first, last))
  }
  const setLast = last => change({ last }, sayDays(stay.first, last))
  const setWeek = fields => {
    const { place, hours } = stay
    change({ place, hours, weekdays: weekdaysOf(stay), ...fields }, 'The hours are changed')
  }
  return (
    <>
      <div className="from-to">
        <DayField name="First day" onChange={setFirst} value={stay.first} />
        <span>to</span>
        <DayField min={stay.first} name="Last day" onChange={setLast} value={stay.last} />
      </div>
      <Hours hours={stay.hours} onChange={hours => setWeek({ hours })} />
      {isRhythm && <Weekdays onChange={weekdays => setWeek({ weekdays })} stay={stay} />}
      {isRhythm && <HowLong onChange={setLast} stay={stay} />}
    </>
  )
}

function Name({ stay, change }) {
  const [isWriting, setWriting] = useState(false)
  if (!stay.name && !isWriting) {
    return (
      <button className="link" onClick={() => setWriting(true)} type="button">
        Give it a name
      </button>
    )
  }
  return (
    <TextLine
      aria-label="Name"
      autoFocus={isWriting}
      maxLength={LONGEST_NAME}
      onSend={next => change({ name: next }, next ? `Its name: ${next}` : 'Without a name')}
      placeholder="A name, for example: Summer hours"
      value={stay.name}
    />
  )
}

/** The card of a time at another place: its days, its hours, and what you should know about it. */
export function StayCard({ id }) {
  const { act, arranging, places } = useApp()
  const answer = useAnswer(() => get(`/stay/${id}`), id)
  const stay = answer?.stay
  const isGone = !!answer && !stay
  useEffect(() => {
    if (isGone) {
      arranging.show({})
    }
  }, [isGone])
  if (!stay) {
    return null
  }
  const name = nameOfStay(stay, places)
  const change = (fields, message) => act(() => put('/stay', { id, ...fields }), message)
  const setPlace = place =>
    change({ place, hours: stay.hours, weekdays: weekdaysOf(stay) }, `${nameOfPlace(places, place)} instead`)
  const hasNotes = answer.days.length + answer.on_top.length + answer.elsewhere.length > 0
  return (
    <section aria-label={name} className={`card-of-places c-${places[stay.place]?.color || 'gray'}`}>
      <header>
        <i className="swatch" />
        <PlaceSelect className="gap" label="Place" onChange={setPlace} value={stay.place} />
        <Button icon="trash" label="Remove" onClick={() => arranging.remove(stay, `Removed: ${name}`)} />
        <Button icon="close" label="Close" onClick={() => arranging.show({})} />
      </header>
      <Fields change={change} stay={stay} />
      <Name change={change} stay={stay} />
      {hasNotes && (
        <ul className="notes">
          <WhatIsInside
            answer={answer}
            onTakeIn={days => change({ clear: days }, `${name}: also ${daysText(days[0], days.at(-1))}`)}
          />
          <WhatIsElsewhere entries={answer.elsewhere} stay={stay} />
        </ul>
      )}
    </section>
  )
}
