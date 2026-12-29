// A rule is a text like "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH".
import { useState } from 'react'
import { DayField } from '../picker/day-field.jsx'
import { dayOfRule, partsOf, RULE_DAYS, ruleWords } from '../repeat-words.js'
import { DAYS, weekday } from '../time.js'
import { Field, TextField } from '../ui/field.jsx'
import { Input } from '../ui/input.jsx'

const ruleOf = parts =>
  Object.entries(parts)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${value}`)
    .join(';')

const WEEKS_OF_EACH_MONTH = 4
const LAST = -1
const usualRules = day => {
  const letters = RULE_DAYS[weekday(day)]
  const week = Math.ceil(Number(day.slice(8)) / 7)
  return [
    'FREQ=DAILY',
    'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
    `FREQ=WEEKLY;BYDAY=${letters}`,
    `FREQ=WEEKLY;INTERVAL=2;BYDAY=${letters}`,
    'FREQ=MONTHLY',
    `FREQ=MONTHLY;BYDAY=${week > WEEKS_OF_EACH_MONTH ? LAST : week}${letters}`,
    'FREQ=YEARLY',
  ]
}

export function Repeat({ value: rule, day, onChange }) {
  const [isOwn, setOwn] = useState(false)
  if (!day) {
    return null
  }
  const letters = RULE_DAYS[weekday(day)]
  const usual = usualRules(day)
  const isOther = rule && !usual.includes(rule) && !isOwn

  const choose = event => {
    const chosen = event.target.value
    setOwn(chosen === 'own')
    if (chosen !== 'own') {
      onChange(chosen || null)
    } else if (!rule) {
      onChange(`FREQ=WEEKLY;BYDAY=${letters}`)
    }
  }
  return (
    <>
      <Field label="Repeat">
        <select aria-label="Repeat" onChange={choose} value={isOwn ? 'own' : rule || ''}>
          <option value="">Never</option>
          {usual.map(r => (
            <option key={r} value={r}>
              {ruleWords(r)}
            </option>
          ))}
          {isOther && <option value={rule}>{ruleWords(rule)}</option>}
          <option value="own">Other…</option>
        </select>
      </Field>
      {isOwn && rule && <OwnRule day={day} letters={letters} onChange={onChange} rule={rule} />}
    </>
  )
}

function OwnRule({ rule, day, letters, onChange }) {
  const parts = partsOf(rule)
  const change = more => onChange(ruleOf({ ...parts, ...more }))
  const changeUnit = event => {
    const unit = event.target.value
    change({ FREQ: unit, BYDAY: unit === 'WEEKLY' ? letters : '', BYMONTHDAY: '' })
  }
  return (
    <div className="own-rule">
      <label>
        Every{' '}
        <TextField
          max="99"
          min="1"
          onChange={interval => change({ INTERVAL: interval > 1 ? interval : '' })}
          textOf={String}
          type="number"
          value={parts.INTERVAL || 1}
          valueOf={Number}
        />
      </label>
      <select aria-label="Unit" onChange={changeUnit} value={parts.FREQ}>
        <option value="DAILY">days</option>
        <option value="WEEKLY">weeks</option>
        <option value="MONTHLY">months</option>
        <option value="YEARLY">years</option>
      </select>
      {parts.FREQ === 'WEEKLY' && (
        <Weekdays chosen={(parts.BYDAY || letters).split(',')} onChange={days => change({ BYDAY: days.join(',') })} />
      )}
      <End day={day} onChange={change} parts={parts} />
    </div>
  )
}

function Weekdays({ chosen, onChange }) {
  const turn = letters => {
    const isTurnedOn = !chosen.includes(letters)
    const days = RULE_DAYS.filter(day => (day === letters ? isTurnedOn : chosen.includes(day)))
    if (days.length) {
      onChange(days)
    }
  }
  return (
    <span className="days small">
      {RULE_DAYS.map((letters, index) => (
        <button
          aria-label={DAYS[index]}
          aria-pressed={chosen.includes(letters)}
          key={letters}
          onClick={() => turn(letters)}
          type="button"
        >
          {DAYS[index].slice(0, 2)}
        </button>
      ))}
    </span>
  )
}

// It ends on a day, or after some times, never both.
const End = ({ parts, day, onChange }) => (
  <>
    <span>until</span>
    <DayField
      min={day}
      name="until, the last day of the repeat"
      none="no end"
      onChange={last => onChange({ UNTIL: last ? last.replaceAll('-', '') : '', COUNT: '' })}
      value={parts.UNTIL ? dayOfRule(parts.UNTIL) : null}
    />
    <label>
      or{' '}
      <Input
        min="1"
        onChange={event => onChange({ COUNT: event.target.value, UNTIL: '' })}
        placeholder="∞"
        type="number"
        value={parts.COUNT || ''}
      />{' '}
      times
    </label>
  </>
)
