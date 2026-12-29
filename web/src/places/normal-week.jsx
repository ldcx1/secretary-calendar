import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { useKeptWords, useLeave } from '../app/unsaved.jsx'
import { get, newId, post, put } from '../door.js'
import { DAYS, timeText } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Colors } from '../ui/colors.jsx'
import { TextLine } from '../ui/field.jsx'
import { Icon } from '../ui/icon.jsx'
import { Input } from '../ui/input.jsx'
import { Dialog } from '../ui/window.jsx'
import { NO_PLACE, NOT_SAID, Parts, partsInOrder } from './parts.jsx'
import { placeClass } from './place-of-day.js'
import { insteadText, longDay } from './stay-words.js'

export const LONGEST_NAME = 60
const NOT_FOR_A_NEW_PLACE = ['red', 'gray']

export const freeColor = (colors, places) => {
  const isFree = color => !NOT_FOR_A_NEW_PLACE.includes(color) && !places.some(place => place.color === color)
  return colors.find(isFree) || 'gray'
}

function PlaceRow({ place: { id, name, color } }) {
  const { act } = useApp()
  const rename = next => next && act(() => put('/simple/place', { id, name: next }))
  const remove = () => act(() => post('/simple/place/remove', { id }), `Removed: ${name}`)
  return (
    <li>
      <Colors onChange={next => act(() => put('/simple/place', { id, color: next }))} value={color} />
      <TextLine aria-label="Name of the place" maxLength={LONGEST_NAME} onSend={rename} value={name} />
      <Button icon="trash" label={`Remove ${name}`} onClick={remove} />
    </li>
  )
}

function NewPlace() {
  const { start, act } = useApp()
  const [name, setName] = useState('')
  const [idOfNew, setIdOfNew] = useState(newId)
  const color = freeColor(start.colors, start.places)
  const add = async e => {
    e.preventDefault()
    if (name.trim() && (await act(() => put('/simple/place', { new_id: idOfNew, name, color })))) {
      setName(current => (current === name ? '' : current)) // Another one: you write the next place already.
      setIdOfNew(newId())
    }
  }
  return (
    <li>
      <form onSubmit={add}>
        <i className={`swatch big c-${color}`} />
        <Input
          aria-label="New place"
          maxLength={LONGEST_NAME}
          onChange={e => setName(e.target.value)}
          placeholder="New place"
          value={name}
        />
        <Button disabled={!name.trim()} icon="plus" kind="line" type="submit">
          Add
        </Button>
      </form>
    </li>
  )
}

const partsInWords = (parts, places) => {
  const words = parts.map(([hour, place], n) => {
    const name = places[place]?.name || NOT_SAID
    return n ? `from ${timeText(hour)} ${name}` : name
  })
  return words.join(', ')
}

function Weekday({ number, parts, isOpen, onOpen, onChange }) {
  const { places } = useApp()
  return (
    <li className={placeClass({ parts }, places)}>
      <button aria-expanded={isOpen} className="row" onClick={onOpen} type="button">
        <b>{DAYS[number]}</b>
        <span>{partsInWords(parts, places)}</span>
        <Icon name={isOpen ? 'close' : 'edit'} size={15} />
      </button>
      {isOpen && <Parts nowhere={NOT_SAID} onChange={onChange} parts={parts} />}
    </li>
  )
}

const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const weekOf = days => days.map(parts => (parts?.length ? parts : NO_PLACE))

/** The normal week that counts today, and the later ones: each has the day since when it counts. */
const useWeeks = today => {
  const { say } = useApp()
  const [weeks, setWeeks] = useState(null)
  useEffect(() => {
    get('/week', { day: today })
      .then(({ days, later }) => setWeeks([{ since: today, days }, ...later]))
      .catch(error => say(error.message, { isError: true }))
  }, [])
  return weeks?.map(({ since, days }) => ({ since, days: weekOf(days) }))
}

/** The other normal weeks, and what is different in them. A press shows such a week. */
function OtherWeeks({ weeks, shown, onShow }) {
  const { places } = useApp()
  const wordsOf = (week, before) =>
    week.days.flatMap((parts, n) =>
      isSame(parts, before.days[n]) ? [] : [`${DAYS[n]}: ${partsInWords(parts, places)}`],
    )
  return (
    <ul className="other-weeks">
      {weeks.map((week, n) => (
        <li key={week.since}>
          <span>
            <b>{n ? `From ${longDay(week.since)}` : 'This week'}</b>
            {n > 0 && ` ${wordsOf(week, weeks[n - 1]).join('. ')}`}
          </span>
          {n === shown ? (
            <small>You see it below</small>
          ) : (
            <button className="link" onClick={() => onShow(n)} type="button">
              Show
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

export function NormalWeek({ unsaved, shown: shownBefore = 0 }) {
  const { start, closeAndSave, now } = useApp()
  const [changed, setChanged] = useState({ ...unsaved }) // {the number of a day of the week: its new parts}
  const [shown, setShown] = useState(shownBefore)
  const [openedDay, setOpenedDay] = useState(null)
  const today = now.slice(0, 10)
  const weeks = useWeeks(today)
  const week = weeks?.[Math.min(shown, weeks.length - 1)]
  const isChanged = !!week && week.days.some((parts, n) => changed[n] && !isSame(changed[n], parts))
  const kept = { is: 'week', unsaved: changed, shown }
  const { leave, question } = useLeave(isChanged)
  useKeptWords(isChanged, kept)

  const save = () => {
    // Only what you changed: the other days can have a later rule of their own.
    const days = week.days.map((parts, n) =>
      changed[n] && !isSame(changed[n], parts) ? partsInOrder(changed[n]) : null,
    )
    const from = shown ? `from ${longDay(week.since)}` : 'from this week on'
    const wordsFor = answer => `The normal week is saved, ${from}${insteadText(answer.instead_of)}`
    closeAndSave(() => put('/week', { days, since: week.since }), wordsFor, kept)
  }
  const numbers = DAYS.map((_, n) => (start.settings.first_day + n) % 7)

  return (
    <Dialog
      foot={
        question || (
          <>
            <p className="quiet">A day that you set on its own stays as it is. Past weeks do not change.</p>
            <span className="gap" />
            <Button disabled={!isChanged} kind="main" onClick={save}>
              Save the week
            </Button>
          </>
        )
      }
      onClose={leave}
      size="wide"
      title="Normal week"
    >
      <section className="group">
        <h3>Your places</h3>
        <ul className="set">
          {start.places.map(place => (
            <PlaceRow key={place.id} place={place} />
          ))}
          <NewPlace />
        </ul>
      </section>
      {start.places.length > 0 && week && (
        <section className="group">
          <h3>Where you are in it</h3>
          {weeks.length > 1 && !isChanged && <OtherWeeks onShow={setShown} shown={shown} weeks={weeks} />}
          <ul className="normal">
            {numbers.map(number => (
              <Weekday
                isOpen={openedDay === number}
                key={number}
                number={number}
                onChange={parts => setChanged({ ...changed, [number]: parts })}
                onOpen={() => setOpenedDay(openedDay === number ? null : number)}
                parts={changed[number] || week.days[number]}
              />
            ))}
          </ul>
        </section>
      )}
    </Dialog>
  )
}
