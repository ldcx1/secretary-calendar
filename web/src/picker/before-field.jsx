import { useState } from 'react'
import { Field } from '../ui/field.jsx'
import { TimeField } from './time-field.jsx'

const CHOICES = [
  [0, 'At the time'],
  [5, '5 minutes before'],
  [10, '10 minutes before'],
  [30, '30 minutes before'],
  [60, '1 hour before'],
  [1440, '1 day before'],
]
const FIRST_OWN_CHOICE = 15

// value: [minutes] before, [] for no reminder, null for the usual one. `OwnTime` is the field for a time of your own.
export function Before({ value, onChange, usual, label, OwnTime = TimeField }) {
  const [wantsOwn, setWantsOwn] = useState(false)
  const minutes = value?.length ? value[0] : null
  const isKnown = minutes === null || CHOICES.some(([known]) => known === minutes)
  const isOwn = wantsOwn || !isKnown

  const choose = e => {
    const choice = e.target.value
    setWantsOwn(choice === 'own')
    if (choice === '') {
      onChange(null)
    } else if (choice === 'none') {
      onChange([])
    } else {
      onChange([choice === 'own' ? minutes || FIRST_OWN_CHOICE : +choice])
    }
  }
  const choiceOf = () => {
    if (isOwn) {
      return 'own'
    }
    if (!value) {
      return ''
    }
    return minutes ?? 'none'
  }

  return (
    <>
      <Field label={label}>
        <select onChange={choose} value={choiceOf()}>
          {usual && <option value="">As in the settings</option>}
          <option value="none">No reminder</option>
          {CHOICES.map(([known, name]) => (
            <option key={known} value={known}>
              {name}
            </option>
          ))}
          <option value="own">Another time before…</option>
        </select>
      </Field>
      {isOwn && (
        <OwnTime
          kind="length"
          label={`${label}: how long before`}
          onChange={next => next && onChange([next])}
          value={Math.abs(minutes) || FIRST_OWN_CHOICE}
        />
      )}
    </>
  )
}
