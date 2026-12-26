import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { post } from '../door.js'
import { daysBetween, monthName } from '../time.js'
import { Switch } from '../ui/button.jsx'
import { Field } from '../ui/field.jsx'
import { Input } from '../ui/input.jsx'
import { ageOf, daysLeftText, longDay, TYPES, withCapital } from './words.js'

const FIELDS = {
  birthday: ['month', 'day', 'year', 'leap'],
  anniversary: ['month', 'day', 'year', 'leap'],
  payday: ['day', 'weekend'],
  countdown: ['after'],
}
const PAUSE = 120 // milliseconds without a change, before it asks the server
const NOTHING = '\u00a0' // It keeps the height of the line.

const numbersTo = last => [...Array(last).keys()].map(n => n + 1)

export const specialOf = (special, dayOfForm) => {
  const [, month, day] = dayOfForm.split('-').map(Number)
  const usual = { month, day, year: null, leap: 'before', weekend: 'stay', after: false }
  const fields = FIELDS[special.type].map(name => [name, special[name] ?? usual[name]])
  return { type: special.type, icon: special.icon || null, ...Object.fromEntries(fields) }
}

const useNextDay = specialAsText => {
  const [next, setNext] = useState(null)
  useEffect(() => {
    let isCurrent = true
    const ask = async () => {
      try {
        const answer = await post('/special', JSON.parse(specialAsText))
        if (isCurrent) {
          setNext(answer)
        }
      } catch {
        // The line below the fields keeps its last words.
      }
    }
    const timer = setTimeout(ask, PAUSE)
    return () => {
      isCurrent = false
      clearTimeout(timer)
    }
  }, [specialAsText])
  return next
}

const wordsOf = (next, type, today) => {
  if (!next) {
    return NOTHING
  }
  if (next.wrong) {
    return withCapital(next.wrong)
  }
  if (!next.day) {
    return 'This day is over'
  }
  const days = daysBetween(today, next.day)
  const countdown = days > 1 ? `in ${daysLeftText(days)}` : daysLeftText(days)
  return [longDay(next.day, today), ageOf({ type, years: next.years }), countdown].filter(Boolean).join(', ')
}

function TypeChoice({ special, onChange }) {
  const { start } = useApp()
  const usualIcon = start.special[special.type].icon
  const ownIcon = special.icon && special.icon !== usualIcon ? special.icon : null
  return (
    <div aria-label="Type" className="types" role="radiogroup">
      {Object.entries(TYPES).map(([type, { name }]) => (
        <button
          aria-checked={special.type === type}
          className="chip"
          key={type}
          onClick={() => onChange({ type, icon: ownIcon })}
          role="radio"
          type="button"
        >
          <i className="em">{start.special[type].icon}</i>
          {name}
        </button>
      ))}
    </div>
  )
}

const Digits = ({ label, value, onChange, ...rest }) => {
  const writeDigits = ({ target }) => {
    target.value = target.value.replace(/\D/g, '') // Without its letter the number can be the same as before.
    onChange(target.value)
  }
  return (
    <Field label={label}>
      <Input {...rest} inputMode="numeric" onChange={writeDigits} type="text" value={value ?? ''} />
    </Field>
  )
}

function DayOfYearFields({ special, year, onChange }) {
  const isLeapDay = special.month === 2 && special.day === 29
  return (
    <>
      <Digits
        label="Day"
        maxLength={2}
        onChange={digits => onChange({ month: special.month, day: digits && +digits })}
        value={special.day}
      />
      <Field label="Month">
        <select onChange={e => onChange({ month: +e.target.value, day: special.day })} value={special.month}>
          {numbersTo(12).map(month => (
            <option key={month} value={month}>
              {monthName(`2000-${String(month).padStart(2, '0')}-01`)}
            </option>
          ))}
        </select>
      </Field>
      <Digits
        label={special.type === 'birthday' ? 'Year of birth' : 'First year'}
        maxLength={4}
        onChange={digits => onChange({ year: digits ? +digits : null })}
        placeholder="optional"
        value={year}
      />
      {isLeapDay && (
        <Field label="In a year without this day" wide>
          <select onChange={e => onChange({ leap: e.target.value })} value={special.leap}>
            <option value="before">28 February</option>
            <option value="after">1 March</option>
          </select>
        </Field>
      )}
    </>
  )
}

function PaydayFields({ special, onChange }) {
  const chooseDay = e => {
    const day = e.target.value
    onChange({ day: day === 'last' ? 'last' : +day })
  }
  return (
    <>
      <Field label="Day of the month">
        <select onChange={chooseDay} value={special.day}>
          <option value="last">the last working day</option>
          {numbersTo(31).map(day => (
            <option key={day} value={day}>
              {day}
            </option>
          ))}
        </select>
      </Field>
      {special.day !== 'last' && (
        <Field label="On a weekend">
          <select onChange={e => onChange({ day: special.day, weekend: e.target.value })} value={special.weekend}>
            <option value="stay">it stays</option>
            <option value="before">the Friday before</option>
            <option value="after">the Monday after</option>
          </select>
        </Field>
      )}
    </>
  )
}

export function SpecialWhen({ values, onChange, day, today, children }) {
  const chosen = values.special
  const special = specialOf(chosen, day)
  const isPayday = special.type === 'payday'
  const isCountdown = special.type === 'countdown'
  const start = values.time ? `${day}T${values.time}` : day
  const next = useNextDay(JSON.stringify(isCountdown ? { special, start } : { special }))
  const change = more => onChange({ special: { ...chosen, ...more } })
  return (
    <div aria-label="When" className="when special" role="group">
      <TypeChoice onChange={newType => onChange({ special: newType })} special={chosen} />
      {!isPayday && !isCountdown && <DayOfYearFields special={special} onChange={change} year={chosen.year} />}
      {isPayday && <PaydayFields special={special} onChange={change} />}
      {isCountdown && children}
      <p className={`info ${next?.wrong ? 'bad' : ''}`}>{wordsOf(next, special.type, today)}</p>
      {isCountdown && (
        <Switch on={special.after} onChange={after => change({ after })}>
          After the day, count on: “12 days ago”
        </Switch>
      )}
    </div>
  )
}
