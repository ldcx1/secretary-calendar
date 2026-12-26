import { useState } from 'react'
import { addDays, dayShort } from '../time.js'
import { isEnter } from './enter.js'
import { Input } from './input.jsx'
import { useLine } from './use-line.js'

export const Field = ({ label, children, hint, wide }) => (
  <label className={`field ${wide ? 'wide' : ''}`}>
    <span>{label}</span>
    {children}
    {hint && <small>{hint}</small>}
  </label>
)

/** `help`: one paragraph below the group, or a list of them. */
export const Group = ({ title, help, children }) => (
  <section className="group">
    {title && <h3>{title}</h3>}
    <div className="set">{children}</div>
    {[help]
      .flat()
      .filter(Boolean)
      .map(text => (
        <p className="help" key={text}>
          {text}
        </p>
      ))}
  </section>
)

export const TextField = ({ value, valueOf, textOf, onChange, type = 'text', ...rest }) => {
  const [text, setText] = useState(null)
  const write = e => {
    setText(e.target.value)
    onChange(valueOf(e.target.value))
  }
  return (
    <Input
      {...rest}
      autoComplete="off"
      onBlur={() => setText(null)}
      onChange={write}
      type={type}
      value={text ?? textOf(value)}
    />
  )
}

export const TextLine = ({ value, onSend, ...rest }) => {
  const { text, write, send } = useLine(value, onSend)
  const sendWithEnter = e => {
    if (isEnter(e)) {
      e.preventDefault()
      send()
    }
  }
  return <Input {...rest} onBlur={send} onChange={write} onKeyDown={sendWithEnter} value={text} />
}

const openCalendarOfBrowser = e => {
  try {
    e.target.showPicker()
  } catch {
    // This browser has no such call. It shows its own field.
  }
}

export const DayField = ({ value, onChange, none = 'No day', ...rest }) => {
  const stepWithArrows = e => {
    const step = { ArrowUp: 1, ArrowDown: -1 }[e.key]
    if (value && step) {
      e.preventDefault()
      onChange(addDays(value, step))
    }
  }
  return (
    <span className="day-field">
      <input
        {...rest}
        onChange={e => onChange(e.target.value || null)}
        onClick={openCalendarOfBrowser}
        onKeyDown={stepWithArrows}
        type="date"
        value={value || ''}
      />
      <b>{value ? dayShort(value) : none}</b>
    </span>
  )
}
