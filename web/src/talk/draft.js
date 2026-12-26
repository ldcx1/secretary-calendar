// What you typed and did not send is still there when you open the talk again.
import { useRef, useState } from 'react'

const drafts = new Map()

export const useDraft = (about, first = '') => {
  const [text, setText] = useState(drafts.get(about) || first)
  const latest = useRef(text)
  const write = words => {
    latest.current = words
    setText(words)
    if (words) {
      drafts.set(about, words)
    } else {
      drafts.delete(about)
    }
  }
  return {
    text,
    write,
    // While a question goes out, you can write the next one already: that one stays.
    takeOut: question => latest.current.trim() === question && write(''),
    giveBack: question => {
      const isFree = !latest.current
      if (isFree) {
        write(question)
      }
      return isFree
    },
  }
}
