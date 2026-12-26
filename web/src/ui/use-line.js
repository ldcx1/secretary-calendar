import { useRef, useState } from 'react'
import { useWhenClosed } from './when-closed.js'

// A field that sends its text when the person leaves it, not at each letter. `onSend` gives a promise: until the answer is
// here, the field shows the new text, and not the stored one again.
export const useLine = (value, onSend) => {
  const [text, setText] = useState(null) // null: the stored text
  const sent = useRef(null)
  const send = async () => {
    const isNew = text !== null && text.trim() !== value
    if (isNew && text === sent.current) {
      return
    }
    if (isNew) {
      sent.current = text
      await onSend(text.trim())
      sent.current = null
    }
    setText(current => (current === text ? null : current))
  }
  useWhenClosed(send)
  return { text: text ?? value, write: e => setText(e.target.value), send }
}
