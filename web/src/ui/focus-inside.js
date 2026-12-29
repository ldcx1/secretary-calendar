import { useEffect, useRef } from 'react'
import { useBackOfWindow } from './back.js'

const CAN_HAVE_FOCUS =
  'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'

const turnAround = (e, box) => {
  const all = [...box.querySelectorAll(CAN_HAVE_FOCUS)].filter(element => element.offsetParent)
  const first = all[0]
  const last = all.at(-1)
  const [end, next] = e.shiftKey ? [first, last] : [last, first]
  const { activeElement } = document
  const isInside = activeElement !== box && box.contains(activeElement)
  if (end && (!isInside || activeElement === end)) {
    e.preventDefault()
    next.focus()
  }
}

// The focus goes to the part that waits for you (data-first), or to the window itself. On any other button it would
// draw a ring that nobody asked for, and in a field it would open the keyboard of a phone.
export const useFocusInside = (ref, onClose) => {
  const latestClose = useRef(null)
  latestClose.current = onClose
  useBackOfWindow(latestClose)
  useEffect(() => {
    const box = ref.current
    const before = document.activeElement
    if (!box.contains(before)) {
      const first = box.querySelector('[data-first]') || box
      first.focus({ preventScroll: true })
    }
    const onKey = e => {
      const isListOpen = !!box.querySelector('.wheels, .choose-day, [popover]') // Escape closes this list first.
      if (e.key === 'Escape' && !isListOpen) {
        e.stopPropagation()
        e.preventDefault()
        latestClose.current()
      }
      if (e.key === 'Tab') {
        turnAround(e, box)
      }
    }
    // The focus falls to the body when its button goes away, for example with "Remove".
    const onKeyWithoutFocus = e => {
      if (e.target === document.body) {
        onKey(e)
      }
    }
    box.addEventListener('keydown', onKey)
    document.addEventListener('keydown', onKeyWithoutFocus)
    return () => {
      box.removeEventListener('keydown', onKey)
      document.removeEventListener('keydown', onKeyWithoutFocus)
      if (before?.isConnected) {
        before.focus({ preventScroll: true })
      }
    }
  }, [])
}
