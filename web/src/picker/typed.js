import { useRef, useState } from 'react'

// What you write in the field. It counts at once, so the form around it is quiet when you press a button.
// A text that cannot be read brings back the value before it.
export const useTyped = ({ value, onChange, read }) => {
  const [text, setText] = useState(null) // null: you do not write
  const [wrong, setWrong] = useState(null) // the last text that cannot be read
  const before = useRef(null)

  const change = next => {
    if (next !== value) {
      onChange(next)
    }
  }
  const clear = () => {
    setText(null)
    setWrong(null)
  }
  const type = next => {
    if (text === null) {
      before.current = value ?? null
    }
    setText(next)
    setWrong(null)
    if (next.trim()) {
      change(read(next) ?? before.current)
    }
  }

  const typedValue = text ? read(text) : null
  const isWrong = !!text?.trim() && typedValue === null
  const finish = () => {
    if (text === null) {
      return
    }
    setText(null)
    setWrong(isWrong ? text : null)
    if (!isWrong) {
      change(typedValue)
    }
  }

  return {
    text,
    wrong,
    setWrong,
    value: typedValue,
    valueBefore: text === null ? value : before.current,
    isEmptied: text === '' && !!value,
    isWrong,
    type,
    finish,
    change,
    clear,
  }
}
