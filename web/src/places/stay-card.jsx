import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get, post, put } from '../door.js'
import { DayField } from '../picker/day-field.jsx'
import { addDays, DAYS, range, weekday } from '../time.js'
import { Button } from '../ui/button.jsx'
import { TextLine } from '../ui/field.jsx'
import { Hours } from './hours.jsx'
import { HowLong, Weeks } from './how-long.jsx'
import { LONGEST_NAME } from './normal-week.jsx'
import { PlaceSelect } from './place-select.jsx'
import {
  daysText,
  EACH_DAY,
  nameOfPlace,
  nameOfRun,
  nameOfStay,
  runsOfDays,
  weekdaysIn,
  weekdayWords,
} from './stay-words.js'
import { isOnDay } from './weeks.js'

const WEEKS = [1, 2, 3, 4]
const LETTERS_OF_A_DAY = 2

function Weekdays({ chosen, onChange }) {
  const { first_day: firstDay } = useApp().start.settings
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

/** The days on which something else counts: a day of its own, or a shorter time that lies on this one. */
function WhatIsInside({ answer, name, onTakeIn }) {
  const { arranging, places } = useApp()
  const { days, on_top: onTop } = answer
  return (
    <>
      {runsOfDays(days).map(run => (
        <li className="tall" key={run.days[0]}>
          <span>
            On {daysText(run.days[0], run.days.at(-1))}: {nameOfRun(run, places)}
          </span>
          <button className="link" onClick={() => onTakeIn(run.days)} type="button">
            Use {name} on {run.days.length === 1 ? 'this day' : 'these days'} too
          </button>
        </li>
      ))}
      {onTop.map(stay => (
        <li key={stay.id}>
          <span>
            On {daysText(stay.first, stay.last)}: {nameOfStay(stay, places)}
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

const isLongerThanItsRhythm = ({ first, last, week }) => range(first, addDays(last, 1)).some(day => !week[weekday(day)])

function Rhythm({ stay, change, setLast }) {
  const { arranging, places } = useApp()
  const [chosen, setChosen] = useState(null)
  const { first, last } = stay
  const hasGaps = isLongerThanItsRhythm(stay)
  const weekdays = weekdaysIn(stay)
  const firstWeek = range(first, addDays(last, 1)).slice(0, DAYS.length)
  const value = chosen || (stay.hours || hasGaps ? 'weekly' : 'days')
  const name = nameOfStay(stay, places)
  const choose = next => {
    setChosen(next)
    if (next === 'days' && hasGaps) {
      change({ weekdays: EACH_DAY }, `${name}: ${daysText(first, last)}`)
    }
  }
  return (
    <>
      <HowLong days={firstWeek.filter(day => isOnDay(stay, day))} hasUntil={false} onChange={choose} value={value} />
      {value === 'weekly' && (
        <>
          <Weekdays chosen={weekdays} onChange={next => change({ weekdays: next }, `${name}: ${weekdayWords(next)}`)} />
          <Weeks
            first={first}
            last={last}
            numbers={WEEKS}
            onAlways={() => arranging.makeAlways(stay)}
            onLast={end => setLast(end, { weekdays })}
            weekdays={weekdays}
          />
        </>
      )}
    </>
  )
}

function Fields({ stay, change }) {
  const { places } = useApp()
  const sayDays = (first, last) => `${nameOfStay(stay, places)}: ${daysText(first, last)}`
  const setFirst = first => {
    const last = first > stay.last ? first : stay.last
    change({ first, last }, sayDays(first, last))
  }
  const setLast = (last, more) => change({ last, ...more }, sayDays(stay.first, last))
  const setHours = hours => change({ hours }, `${nameOfStay({ ...stay, hours }, places)}`)
  return (
    <>
      <div className="from-to">
        <DayField name="First day" onChange={setFirst} value={stay.first} />
        <span>to</span>
        <DayField min={stay.first} name="Last day" onChange={last => setLast(last)} value={stay.last} />
      </div>
      <Hours hours={stay.hours} isSaved onChange={setHours} />
      <Rhythm change={change} setLast={setLast} stay={stay} />
    </>
  )
}

function Name({ stay, change }) {
  const { has_feed: hasFeed, settings } = useApp().start
  const [isWriting, setWriting] = useState(false)
  if (!stay.name && !isWriting) {
    return (
      <button className="link" onClick={() => setWriting(true)} type="button">
        Give it a name
      </button>
    )
  }
  const isInTheFeed = hasFeed && settings.feed_places !== 'none'
  return (
    <label className="name-of-stay">
      <TextLine
        aria-label="Name"
        autoFocus={isWriting}
        maxLength={LONGEST_NAME}
        onSend={next => change({ name: next }, next ? `Its name: ${next}` : 'Without a name')}
        placeholder="A name, for example: Summer hours"
        value={stay.name}
      />
      {isInTheFeed && <small>Who reads your feed sees this name.</small>}
    </label>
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
  const setPlace = place => change({ place }, `${nameOfPlace(places, place)} instead`)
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
            name={name}
            onTakeIn={days => change({ clear: days }, `${name}: also ${daysText(days[0], days.at(-1))}`)}
          />
          <WhatIsElsewhere entries={answer.elsewhere} stay={stay} />
        </ul>
      )}
    </section>
  )
}
