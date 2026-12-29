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
import { NO_PLACE, Parts, partsInOrder } from './parts.jsx'
import { placeClass } from './place-of-day.js'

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

function Weekday({ number, parts, isOpen, onOpen, onChange }) {
  const { places } = useApp()
  const words = parts.map(([hour, place], n) => {
    const name = places[place]?.name || 'No place'
    return n ? `from ${timeText(hour)} ${name}` : name
  })
  return (
    <li className={placeClass({ parts }, places)}>
      <button aria-expanded={isOpen} className="row" onClick={onOpen} type="button">
        <b>{DAYS[number]}</b>
        <span>{words.join(', ')}</span>
        <Icon name={isOpen ? 'close' : 'edit'} size={15} />
      </button>
      {isOpen && <Parts onChange={onChange} parts={parts} />}
    </li>
  )
}

const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function NormalWeek({ unsaved }) {
  const { start, closeAndSave, now, say } = useApp()
  const [days, setDays] = useState(unsaved || null)
  const [saved, setSaved] = useState(null)
  const [openedDay, setOpenedDay] = useState(null)
  const today = now.slice(0, 10)
  const isChanged = !!saved && !isSame(days, saved)
  const { leave, question } = useLeave(isChanged)
  useKeptWords(isChanged, { is: 'week', unsaved: days })

  useEffect(() => {
    get('/week', { day: today })
      .then(answer => {
        const week = answer.days.map(parts => (parts?.length ? parts : NO_PLACE))
        setDays(unsaved || week)
        setSaved(week)
      })
      .catch(error => say(error.message, { isError: true }))
  }, [])

  const save = () =>
    closeAndSave(
      () => put('/week', { days: days.map(partsInOrder), since: today }),
      'The normal week is saved. It starts this week',
      { is: 'week', unsaved: days },
    )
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
      title="Places and the normal week"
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
      {start.places.length > 0 && days && (
        <section className="group">
          <h3>The normal week</h3>
          <ul className="normal">
            {numbers.map(number => (
              <Weekday
                isOpen={openedDay === number}
                key={number}
                number={number}
                onChange={parts => setDays(days.with(number, parts))}
                onOpen={() => setOpenedDay(openedDay === number ? null : number)}
                parts={days[number]}
              />
            ))}
          </ul>
        </section>
      )}
    </Dialog>
  )
}
