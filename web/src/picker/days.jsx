// The days of a month, to choose one of them. Six weeks stand there in each month, so nothing moves below it.
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../app/context.js'
import { addDays, addMonths, DAYS, dayLong, monthName, monthShort, range, startOfWeek, weekday } from '../time.js'
import { Button } from '../ui/button.jsx'

const WEEKS_ON_THE_PAGE = [0, 1, 2, 3, 4, 5]
const daysOfWeek = first => range(first, addDays(first, 7))

const STEP_OF_KEY = {
  ArrowLeft: day => addDays(day, -1),
  ArrowRight: day => addDays(day, 1),
  ArrowUp: day => addDays(day, -7),
  ArrowDown: day => addDays(day, 7),
  Home: (day, firstDayOfWeek) => startOfWeek(day, firstDayOfWeek),
  End: (day, firstDayOfWeek) => addDays(startOfWeek(day, firstDayOfWeek), 6),
}
const MONTHS_OF_KEY = { PageUp: -1, PageDown: 1 }

const dayOfKey = (event, day, firstDayOfWeek) => {
  const months = MONTHS_OF_KEY[event.key]
  if (months) {
    return addMonths(day, months * (event.shiftKey ? 12 : 1))
  }
  return STEP_OF_KEY[event.key]?.(day, firstDayOfWeek)
}

const isIn = ({ min, max }) => {
  return day => !(min && day < min) && !(max && day > max)
}
const nearestIn = ({ min, max }, day) => {
  if (min && day < min) {
    return min
  }
  return max && day > max ? max : day
}

const isWeekend = day => weekday(day) > 4

const classOf = (day, { month, today }) => {
  const names = [
    isWeekend(day) ? 'weekend' : '',
    day.slice(0, 7) === month ? '' : 'beside',
    day === today ? 'today' : '',
  ]
  return names.filter(Boolean).join(' ')
}

const nameOf = (day, today) => {
  const year = day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`
  return `${dayLong(day)}${year}${day === today ? ', today' : ''}`
}

function Head({ month, limits, today, onGo, onPick, onWantsKeyboard }) {
  const first = `${month}-01`
  const next = addMonths(first, 1)
  const name = onWantsKeyboard ? monthShort : monthName // One button more leaves less room.
  return (
    <header>
      <b aria-live="polite">
        {name(first)} <small>{month.slice(0, 4)}</small>
      </b>
      {onWantsKeyboard && <Button icon="edit" label="Write it with the keyboard" onClick={onWantsKeyboard} />}
      <Button disabled={limits.min >= first} icon="left" label="The month before" onClick={() => onGo(-1)} />
      <Button disabled={!isIn(limits)(today)} onClick={() => onPick(today)}>
        Today
      </Button>
      <Button disabled={limits.max < next} icon="right" label="The next month" onClick={() => onGo(1)} />
    </header>
  )
}

// A press on a button here leaves the focus where it is. Safari would take it away, and the days would close.
const keepFocus = event => event.preventDefault()

export function Days({ value, first, limits, label, onPick, onWantsKeyboard, box, onKeyDown, ...rest }) {
  const { now, start } = useApp()
  const firstDayOfWeek = start.settings.first_day
  const today = now.slice(0, 10)
  const [at, setAt] = useState(value ?? first) // the day where a key goes on
  const grid = useRef(null)
  const isMovedByKey = useRef(false)
  useEffect(() => setAt(value ?? first), [value])
  useEffect(() => {
    if (isMovedByKey.current) {
      isMovedByKey.current = false
      grid.current.querySelector('[tabindex="0"]').focus()
    }
  }, [at])

  const month = at.slice(0, 7)
  const firstOnPage = startOfWeek(`${month}-01`, firstDayOfWeek)
  const go = months => setAt(nearestIn(limits, addMonths(at, months)))
  const moveWithKeys = event => {
    const next = dayOfKey(event, at, firstDayOfWeek)
    if (next && event.target.role === 'gridcell') {
      event.preventDefault()
      event.stopPropagation()
      isMovedByKey.current = nearestIn(limits, next) !== at
      setAt(nearestIn(limits, next))
    } else {
      onKeyDown(event)
    }
  }
  return (
    <div
      aria-label={`${label}: choose`}
      className="choose-day"
      {...rest}
      onKeyDown={moveWithKeys}
      onMouseDown={keepFocus}
      ref={box}
      role="dialog"
    >
      <Head limits={limits} month={month} onGo={go} onPick={onPick} onWantsKeyboard={onWantsKeyboard} today={today} />
      <div aria-label={`${monthName(at)} ${at.slice(0, 4)}`} className="days-of-month" ref={grid} role="grid">
        <NamesOfDays first={firstOnPage} />
        {WEEKS_ON_THE_PAGE.map(week => (
          <div key={week} role="row">
            {daysOfWeek(addDays(firstOnPage, 7 * week)).map((day, place) => (
              <button
                aria-disabled={!isIn(limits)(day) || undefined}
                aria-label={nameOf(day, today)}
                aria-selected={day === value}
                className={classOf(day, { month, today })}
                key={place}
                onClick={() => isIn(limits)(day) && onPick(day)}
                role="gridcell"
                tabIndex={day === at ? 0 : -1}
                type="button"
              >
                <span>{Number(day.slice(8))}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

const NamesOfDays = ({ first }) => (
  <div role="row">
    {daysOfWeek(first).map(day => (
      <span aria-label={DAYS[weekday(day)]} className={isWeekend(day) ? 'weekend' : ''} key={day} role="columnheader">
        {DAYS[weekday(day)].slice(0, 2)}
      </span>
    ))}
  </div>
)
