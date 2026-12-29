import { useState } from 'react'
import { useApp } from '../app/context.js'
import { put } from '../door.js'
import { DayField } from '../picker/day-field.jsx'
import { addDays, dayLong, DAYS, range, startOfWeek, weekday } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Popover } from '../ui/window.jsx'
import { HowLong } from './how-long.jsx'
import { NO_PLACE, NOT_SAID, Parts, partsInOrder } from './parts.jsx'
import { AWAY, daysText, nameOfStay, weekdayWords } from './stay-words.js'
import { alwaysOnDays, isOnDay, weekOfDays, weekOfTheseDays } from './weeks.js'

const MOST_DAYS = 14

const wordsOf = (parts, places) => {
  const names = parts.map(([, place]) => places.find(({ id }) => id === place)?.name || AWAY)
  return names.join(', then ') || AWAY
}

const toggle = (days, day) => {
  if (!days.includes(day)) {
    return [...days, day].sort()
  }
  return days.length > 1 ? days.filter(other => other !== day) : days
}

function NoPlacesYet({ at }) {
  const { close, narrow, setOpen } = useApp()
  return (
    <Popover at={at} label="Places" narrow={narrow} onClose={close}>
      <div className="card">
        <div className="head">
          <h3>Where must you be?</h3>
        </div>
        <div className="in">
          <p className="quiet">A place gives the day a colour. It takes no space from your tasks.</p>
        </div>
        <footer>
          <span className="gap" />
          <Button kind="main" onClick={() => setOpen({ is: 'week' })}>
            Make your places
          </Button>
        </footer>
      </div>
    </Popover>
  )
}

function DayChoice({ days, chosen, onToggle }) {
  return (
    <div aria-label="Days" className="days" role="group">
      {days.slice(0, MOST_DAYS).map(day => (
        <button
          aria-label={dayLong(day)}
          aria-pressed={chosen.includes(day)}
          key={day}
          onClick={() => onToggle(day)}
          type="button"
        >
          <small>{DAYS[weekday(day)].slice(0, 2)}</small>
          {+day.slice(8)}
        </button>
      ))}
    </div>
  )
}

const daysToChoose = (days, firstDayOfWeek) => {
  const start = startOfWeek(days[0], firstDayOfWeek)
  const week = range(start, addDays(start, 7))
  return days.length > 7 || days.at(-1) > week.at(-1) ? days : week
}

const areInARow = days => days.length > 1 && addDays(days[0], days.length - 1) === days.at(-1)

/** What to send for these days, and the words for it. */
const changeFor = ({ chosen, howLong, until, parts, name, today }) => {
  const stay = (last, week) => () => put('/stay', { first: chosen[0], last, week, clear: chosen })
  if (howLong === 'weekly' && until) {
    const weekdays = [...new Set(chosen.map(weekday))].sort()
    const when = `${weekdayWords(weekdays)}, ${daysText(chosen[0], until)}`
    return [stay(until, weekOfTheseDays(chosen, parts)), `${name}: ${when}`]
  }
  if (howLong === 'weekly') {
    return alwaysOnDays({ days: chosen, parts, name, since: chosen[0] > today ? chosen[0] : today })
  }
  const last = howLong === 'until' ? until : chosen.at(-1)
  if (howLong === 'until' || areInARow(chosen)) {
    return [stay(last, weekOfDays(parts)), `${name}: ${daysText(chosen[0], last)}`]
  }
  const which = chosen.length === 1 ? daysText(chosen[0], chosen[0]) : `${chosen.length} days`
  return [() => put('/places', { days: chosen, parts }), `${name}: ${which}`]
}

function PartOfAStay({ stay }) {
  const { arrange, places } = useApp()
  return (
    <p className="quiet">
      Part of {nameOfStay(stay, places)}, {daysText(stay.first, stay.last)}.{' '}
      <button className="link" onClick={() => arrange({ chosen: { stay: stay.id } })} type="button">
        Change all of it
      </button>
    </p>
  )
}

function PlacesOfDays({ days, at }) {
  const { start, data, close, act, arrange, narrow, places, setOpen, now } = useApp()
  const [chosen, setChosen] = useState(days)
  const [howLong, setHowLong] = useState('days')
  const [until, setUntil] = useState(null)
  const info = data?.places?.[days[0]]
  const [parts, setParts] = useState(info?.parts.length ? info.parts : NO_PLACE)
  const isException = chosen.some(day => data?.places?.[day]?.own)
  const below = data?.stays?.findLast(stay => isOnDay(stay, days[0]))
  const asBefore = below ? `As in ${nameOfStay(below, places)}` : 'As in the normal week'

  const save = next => {
    const tidied = partsInOrder(next)
    const name = wordsOf(tidied, start.places)
    const [send, message] = changeFor({ chosen, howLong, until, parts: tidied, name, today: now.slice(0, 10) })
    close()
    act(send, message)
  }
  const changeParts = next => {
    setParts(next)
    const isOneClick = next.length === 1 && parts.length === 1 && howLong === 'days'
    if (isOneClick) {
      save(next)
    }
  }
  const takeBack = () => {
    close()
    act(() => put('/places', { days: chosen, parts: null }), `${asBefore} again`)
  }

  return (
    <Popover at={at} label="Places" narrow={narrow} onClose={close}>
      <div className="card">
        <div className="head">
          <h3 className="gap">{chosen.length === 1 ? dayLong(chosen[0]) : `${chosen.length} days`}</h3>
          <Button icon="close" label="Close" onClick={close} />
        </div>
        <div className="in">
          <DayChoice
            chosen={chosen}
            days={daysToChoose(days, start.settings.first_day)}
            onToggle={day => setChosen(old => toggle(old, day))}
          />
          <Parts hasFirstFocus nowhere={info ? AWAY : NOT_SAID} onChange={changeParts} parts={parts} />
          <HowLong days={chosen} onChange={setHowLong} value={howLong} />
          {howLong !== 'days' && (
            <div className="until">
              <span>Until</span>
              <DayField
                min={chosen.at(-1)}
                name="Until this day"
                none={howLong === 'weekly' ? 'Always' : 'The last day'}
                onChange={setUntil}
                value={until}
              />
            </div>
          )}
          {below && !isException && <PartOfAStay stay={below} />}
        </div>
        <footer>
          {isException && howLong === 'days' ? (
            <button className="link" onClick={takeBack} type="button">
              {asBefore}
            </button>
          ) : (
            <button className="link" onClick={() => arrange()} type="button">
              Change more days
            </button>
          )}
          <button className="link" onClick={() => setOpen({ is: 'week' })} type="button">
            Normal week
          </button>
          <span className="gap" />
          {(parts.length > 1 || howLong !== 'days') && (
            <Button disabled={howLong === 'until' && !until} kind="main" onClick={() => save(parts)}>
              Save
            </Button>
          )}
        </footer>
      </div>
    </Popover>
  )
}

export function DayPlaces({ days, at }) {
  const { start } = useApp()
  return start.places.length ? <PlacesOfDays at={at} days={days} /> : <NoPlacesYet at={at} />
}
