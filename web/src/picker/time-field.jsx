import { useId, useRef } from 'react'
import { useApp } from '../app/context.js'
import { is12, length, MINUTES_OF_A_DAY, timeText } from '../time.js'
import { Field } from '../ui/field.jsx'
import { Input } from '../ui/input.jsx'
import { keysOf, useFieldValue } from './field-value.js'
import { readLength, readTime } from './typed-time.js'
import { Wheels } from './wheels.jsx'

const MORNING = '09:00'

const between = (low, value, high) => Math.max(low, Math.min(value, high))

const readUpTo = max => text => {
  const minutes = readLength(text)
  return minutes && Math.min(max, minutes)
}

function WrongText({ text, isTime }) {
  const help = isTime ? 'time. Write it like 14:37, 1437, 9 or 2pm' : 'length. Write it like 45, 1:30 or 2h'
  return (
    <p className="info bad wrong" role="alert">
      “{text.slice(0, 20)}” is not a {help}.
    </p>
  )
}

function TimeInput({ field, first, input, isTime, isTouch, listsId, name, opensWithFocus, value, ...props }) {
  const wasOpen = useRef(false)
  const { typed, panel } = field
  const textOf = isTime ? timeText : length
  const isTurning = isTouch && !panel.isWriting // The lists give the value, and no keyboard opens.
  const keyboard = isTime && is12() ? 'text' : 'numeric'
  const click = () => {
    if (wasOpen.current && isTurning) {
      panel.close()
    } else {
      field.openLists()
    }
  }
  const focus = e => {
    if (!isTouch) {
      e.target.select()
    }
    if (opensWithFocus) {
      field.openLists()
    }
  }
  return (
    <Input
      {...props}
      aria-controls={panel.isOpen ? listsId : undefined}
      aria-expanded={panel.isOpen}
      aria-haspopup="dialog"
      aria-invalid={typed.wrong !== null || undefined}
      aria-label={name}
      autoComplete="off"
      className="time"
      elementRef={input}
      inputMode={isTurning ? 'none' : keyboard}
      onBlur={field.leave}
      onChange={e => typed.type(e.target.value)}
      onClick={click}
      onFocus={focus}
      onPointerDown={() => {
        wasOpen.current = panel.isOpen
      }}
      placeholder={textOf(first)}
      readOnly={isTurning}
      role="combobox"
      type="text"
      value={typed.text ?? (value ? textOf(value) : '')}
    />
  )
}

// On a phone, and when the lists open with the focus, the line in the middle counts at once. Escape takes this value
// back.
export function TimeField({ kind = 'time', label, name, value, max = MINUTES_OF_A_DAY, ...props }) {
  const { start } = useApp()
  const { disabled, opensWithFocus } = props
  const isTouch = matchMedia('(pointer: coarse)').matches
  const isTime = kind === 'time'
  const ownInput = useRef(null)
  const input = props.inputRef || ownInput
  const lists = useRef(null)
  const listsId = useId()
  const first = props.openAt ?? (isTime ? MORNING : start.settings.length)
  const field = useFieldValue({
    ...props,
    value,
    read: isTime ? readTime : readUpTo(max),
    first,
    countsAtOnce: isTouch || opensWithFocus,
    isTouch,
    input,
    lists,
  })
  const onKeyDown = keysOf(field, { input, lists, onKeyDown: props.onKeyDown })
  const { typed, panel } = field
  const box = (
    <TimeInput
      disabled={disabled}
      field={field}
      first={first}
      input={input}
      isTime={isTime}
      isTouch={isTouch}
      listsId={listsId}
      name={label ? undefined : name}
      onKeyDown={onKeyDown}
      opensWithFocus={opensWithFocus}
      value={value}
    />
  )
  return (
    <>
      {label ? <Field label={label}>{box}</Field> : box}
      {panel.isOpen && (
        <Wheels
          box={lists}
          id={listsId}
          isTime={isTime}
          label={label || name}
          onBlur={field.leave}
          onKeyDown={onKeyDown}
          onLastClicked={() => field.backToField({ preventScroll: true })}
          onPick={picked => field.pick(isTime ? picked : between(1, picked, max))}
          onWantsKeyboard={isTouch && !panel.isWriting ? panel.writeWithKeyboard : null}
          value={typed.value ?? value ?? first}
        />
      )}
      {typed.wrong !== null && <WrongText isTime={isTime} text={typed.wrong} />}
    </>
  )
}
