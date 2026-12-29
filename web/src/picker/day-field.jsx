import { useId, useRef } from 'react'
import { useApp } from '../app/context.js'
import { dayMonth, dayShort, daysBetween } from '../time.js'
import { Field } from '../ui/field.jsx'
import { Input } from '../ui/input.jsx'
import { Days } from './days.jsx'
import { keysOf, useFieldValue } from './field-value.js'
import { readDay } from './typed-day.js'

const FAR = 300 // days

// Far away, the year says more than the day of the week, and both have no room.
const textOf = (day, today) =>
  Math.abs(daysBetween(today, day)) > FAR ? `${dayMonth(day)} ${day.slice(0, 4)}` : dayShort(day)

const isTooEarly = (day, { min }) => !!min && day < min
const isTooLate = (day, { max }) => !!max && day > max

function WrongDay({ text, limits, read }) {
  const day = read(text)
  const isBefore = day && isTooEarly(day, limits)
  const edge = isBefore ? limits.min : limits.max
  return (
    <p className="info bad wrong" role="alert">
      {day
        ? `${dayShort(day)} is ${isBefore ? 'before' : 'after'} ${dayShort(edge)}. Here it is too ${isBefore ? 'early' : 'late'}.`
        : `“${text.slice(0, 20)}” is not a day. Write it like 24, 24 dec, 24.12.2027 or fri.`}
    </p>
  )
}

/**
 * `none`: the words for "no day". Without them the field always keeps a day. `name` is for a field that has its label
 * somewhere else. `min` and `max` are the first and the last day that can be chosen.
 */
export function DayField({ label, name, value, none, min, max, onChange, onOpen }) {
  const today = useApp().now.slice(0, 10)
  const isTouch = matchMedia('(pointer: coarse)').matches
  const input = useRef(null)
  const lists = useRef(null)
  const listsId = useId()
  const limits = { min, max }

  const read = text => readDay(text, today, { isPast: !!max })
  const readInLimits = text => {
    const day = read(text)
    return day && !isTooEarly(day, limits) && !isTooLate(day, limits) ? day : null
  }
  const first = isTooEarly(today, limits) ? min : today
  const field = useFieldValue({
    value,
    onChange: day => (day || none) && onChange(day),
    read: readInLimits,
    first,
    isTouch,
    onOpen,
    input,
    lists,
  })
  const { typed, panel } = field
  const onKeyDown = keysOf(field, { input, lists })
  const isChoosing = isTouch && !panel.isWriting // The days give the value, and no keyboard opens.
  const pick = day => {
    field.pick(day)
    field.backToField({ preventScroll: true })
  }
  const box = (
    <Input
      aria-controls={panel.isOpen ? listsId : undefined}
      aria-expanded={panel.isOpen}
      aria-haspopup="dialog"
      aria-invalid={typed.wrong !== null || undefined}
      aria-label={label ? undefined : name}
      autoComplete="off"
      className="day"
      elementRef={input}
      inputMode={isChoosing ? 'none' : 'text'}
      onBlur={field.leave}
      onChange={e => typed.type(e.target.value)}
      onClick={() => (panel.isOpen && isChoosing ? panel.close() : field.openLists())}
      onFocus={e => isTouch || e.target.select()}
      onKeyDown={onKeyDown}
      placeholder={none || 'Day'}
      readOnly={isChoosing}
      role="combobox"
      type="text"
      value={typed.text ?? (value ? textOf(value, today) : '')}
    />
  )
  return (
    <>
      {label ? <Field label={label}>{box}</Field> : box}
      {panel.isOpen && (
        <Days
          box={lists}
          id={listsId}
          label={label || name}
          limits={limits}
          onBlur={field.leave}
          onKeyDown={onKeyDown}
          onPick={pick}
          onWantsKeyboard={isTouch && !panel.isWriting ? panel.writeWithKeyboard : null}
          first={first}
          value={typed.value ?? value}
        />
      )}
      {typed.wrong !== null && <WrongDay limits={limits} read={read} text={typed.wrong} />}
    </>
  )
}
