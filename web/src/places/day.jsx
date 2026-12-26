import { useState } from 'react'
import { useApp } from '../app/context.js'
import { get, put } from '../door.js'
import { addDays, dayLong, DAYS, dayShort, range, startOfWeek, weekday } from '../time.js'
import { Button, Switch } from '../ui/button.jsx'
import { Popover } from '../ui/window.jsx'
import { NO_PLACE, Parts, partsInOrder } from './parts.jsx'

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

function PlacesOfDays({ days, at }) {
  const { start, data, close, act, narrow, setOpen, now } = useApp()
  const [chosen, setChosen] = useState(days)
  const [isEachWeek, setEachWeek] = useState(false)
  const before = data?.places?.[days[0]]?.parts
  const [parts, setParts] = useState(before?.length ? before : NO_PLACE)
  const isException = chosen.some(day => data?.places?.[day]?.own)

  const save = next => {
    const tidied = partsInOrder(next)
    const words = wordsOf(tidied, start.places)
    close()
    if (isEachWeek) {
      const names = new Set(chosen.map(day => DAYS[weekday(day)]))
      act(() => setNormalWeek(chosen, tidied, now.slice(0, 10)), `Every ${[...names].join(', ')}: ${words}`)
    } else {
      const which = chosen.length === 1 ? dayShort(chosen[0]) : `${chosen.length} days`
      act(() => put('/places', { days: chosen, parts: tidied }), `${which}: ${words}`)
    }
  }
  const changeParts = next => {
    setParts(next)
    const isOneClick = next.length === 1 && parts.length === 1
    if (isOneClick) {
      save(next)
    }
  }
  const backToNormalWeek = () => {
    close()
    act(() => put('/places', { days: chosen, parts: null }), 'As in the normal week again')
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
          <Switch on={isEachWeek} onChange={setEachWeek}>
            Each week from now on
          </Switch>
        </div>
        <footer>
          {isException && !isEachWeek && (
            <button className="link" onClick={backToNormalWeek} type="button">
              As in the normal week
            </button>
          )}
          <button className="link" onClick={() => setOpen({ is: 'week' })} type="button">
            Normal week
          </button>
          <span className="gap" />
          {(parts.length > 1 || isEachWeek) && (
            <Button kind="main" onClick={() => save(parts)}>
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
