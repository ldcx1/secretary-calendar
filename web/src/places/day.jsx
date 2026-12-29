import { useState } from 'react'
import { useApp } from '../app/context.js'
import { get, put } from '../door.js'
import { DayField } from '../picker/day-field.jsx'
import { addDays, dayLong, DAYS, dayShort, range, startOfWeek, weekday } from '../time.js'
import { Button, Choice } from '../ui/button.jsx'
import { Popover } from '../ui/window.jsx'
import { NO_PLACE, Parts, partsInOrder } from './parts.jsx'
import { daysText, nameOfStay } from './stay-words.js'
import { isOnDay, weekOfDays, weekOfTheseDays } from './weeks.js'

const MOST_DAYS = 14

const wordsOf = (parts, places) => {
  const names = parts.map(([, place]) => places.find(({ id }) => id === place)?.name || 'no place')
  return names.join(', then ') || 'no place'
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

const setNormalWeek = async (chosen, parts, today) => {
  const since = chosen[0] > today ? chosen[0] : today
  const isChosen = number => chosen.some(day => weekday(day) === number)
  const { days } = await get('/week', { day: since })
  return put('/week', { days: days.map((old, number) => (isChosen(number) ? parts : old)), since, clear: chosen })
}

const areInARow = days => days.length > 1 && addDays(days[0], days.length - 1) === days.at(-1)

const weekdayNames = days => [...new Set(days.map(day => DAYS[weekday(day)]))]

/** What to send for these days, and the words for it. */
const changeFor = ({ chosen, howLong, until, parts, today }) => {
  const names = weekdayNames(chosen).join(', ')
  const stay = (last, week) => () => put('/stay', { first: chosen[0], last, week, clear: chosen })
  if (howLong === 'weekly') {
    return until
      ? [stay(until, weekOfTheseDays(chosen, parts)), `Every ${names} until ${dayShort(until)}`]
      : [() => setNormalWeek(chosen, parts, today), `Every ${names}`]
  }
  const last = howLong === 'until' ? until : chosen.at(-1)
  if (howLong === 'until' || areInARow(chosen)) {
    return [stay(last, weekOfDays(parts)), daysText(chosen[0], last)]
  }
  const which = chosen.length === 1 ? dayShort(chosen[0]) : `${chosen.length} days`
  return [() => put('/places', { days: chosen, parts }), which]
}

function HowLong({ chosen, value, until, onChange, onUntil }) {
  const [name, ...others] = weekdayNames(chosen)
  const options = [
    ['days', chosen.length === 1 ? 'This day' : 'These days'],
    ['until', 'Until a day'],
    ['weekly', others.length ? 'Each week' : `Each ${name}`],
  ]
  return (
    <>
      <Choice label="How long" onChange={onChange} options={options} value={value} />
      {value !== 'days' && (
        <div className="until">
          <span>Until</span>
          <DayField
            min={chosen.at(-1)}
            name="Until this day"
            none={value === 'weekly' ? 'Always' : 'The last day'}
            onChange={onUntil}
            value={until}
          />
        </div>
      )}
    </>
  )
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
    const [send, when] = changeFor({ chosen, howLong, until, parts: tidied, today: now.slice(0, 10) })
    close()
    act(send, `${when}: ${wordsOf(tidied, start.places)}`)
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
          <Parts hasFirstFocus onChange={changeParts} parts={parts} />
          <HowLong chosen={chosen} onChange={setHowLong} onUntil={setUntil} until={until} value={howLong} />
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
