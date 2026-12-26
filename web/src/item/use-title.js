// The title of the form. In a new task the server reads its words: "call Ana tomorrow 15:00 for 30m #phone ~Work
// !high".
import { useEffect, useRef, useState } from 'react'
import { get } from '../door.js'

const PAUSE_OF_TYPING = 120 // milliseconds

export function useTitle({ isNew, stored, unsaved }) {
  const [text, setText] = useState(unsaved?.text ?? (isNew ? '' : stored))
  const [read, setRead] = useState(unsaved?.read || null)
  const [takenBack, setTakenBack] = useState(unsaved?.takenBack || [])
  const off = takenBack.join('|')
  const isRead = read?.text === text && read.off === off
  const isReadBefore = useRef(!!unsaved && isRead) // "tomorrow" stays the day that it was when you wrote it.
  const field = useRef(null)
  const latest = useRef(null)

  const readNow = async () => {
    const question = { text, off }
    latest.current = question
    const answer = await get('/quick', { text, off: off || undefined })
    if (latest.current === question) {
      setRead({ ...answer, ...question })
    }
  }

  useEffect(() => {
    latest.current = null // An answer to other words is too late.
    if (isReadBefore.current) {
      isReadBefore.current = false
      return undefined
    }
    if (!isNew || !text.trim()) {
      setRead(null)
      return undefined
    }
    const timer = setTimeout(() => readNow().catch(() => {}), PAUSE_OF_TYPING)
    return () => clearTimeout(timer)
  }, [text, off])

  return {
    stored,
    text,
    setText,
    field,
    read,
    isRead,
    readNow,
    takeBack: piece => setTakenBack([...takenBack, piece]),
    name: ((isNew && read?.title) || text).trim(),
    isUnread: isNew && !!text.trim() && !isRead,
    isChanged: isNew ? !!text.trim() : text !== stored,
    toKeep: { text, read, takenBack },
  }
}
