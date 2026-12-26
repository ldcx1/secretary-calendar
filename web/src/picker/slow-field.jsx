// The time field of a setting. It sends the value when the list rests, and not at each line that goes by. `onChange` gives
// a promise of nothing when the server says no: then the field shows the stored value again.
import { useEffect, useRef, useState } from 'react'
import { TimeField } from './time-field.jsx'

const REST = 500 // milliseconds

export function SlowField({ value, onChange, ...rest }) {
  const [chosen, setChosen] = useState(value)
  const waiting = useRef({ value: null, timer: 0 }).current
  waiting.onChange = onChange
  waiting.stored = value

  const send = async () => {
    clearTimeout(waiting.timer)
    if (waiting.value) {
      const next = waiting.value
      waiting.value = null
      const isSaved = await waiting.onChange(next)
      if (!isSaved) {
        setChosen(current => (current === next ? waiting.stored : current))
      }
    }
  }
  useEffect(() => send, [])
  useEffect(() => setChosen(value), [value])

  const choose = next => {
    if (next) {
      setChosen(next)
      waiting.value = next
      clearTimeout(waiting.timer)
      waiting.timer = setTimeout(send, REST)
    }
  }
  return <TimeField {...rest} onChange={choose} value={chosen} />
}
