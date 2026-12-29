import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { gapOf, placeOf } from '../ui/box.js'

const MOST_AT_ONCE = 3
const SECONDS = 6.5
const SECONDS_FOR_MUCH_TEXT = 9
const JUST_NOW = 400 // milliseconds

const isSameError = (one, other) => one.isError && other.isError && one.text === other.text

export const useMessages = () => {
  const [messages, setMessages] = useState([])

  const say = useCallback((text, options = {}) => {
    const id = Math.random()
    const seconds = options.isError || options.isLong ? SECONDS_FOR_MUCH_TEXT : SECONDS
    const message = { id, text, born: Date.now(), ...options }
    setMessages(all => [...all.filter(other => !isSameError(other, message)), message].slice(-MOST_AT_ONCE))
    setTimeout(() => setMessages(all => all.filter(other => other.id !== id)), seconds * 1000)
  }, [])

  const removeUndo = useCallback(id => setMessages(all => all.filter(message => message.undoId !== id)), [])

  const removeOldMessages = () =>
    setMessages(all => all.filter(message => message.isError || Date.now() - message.born < JUST_NOW))

  return { messages, say, removeUndo, removeOldMessages }
}

const BUTTONS = 'button, .tabs.low, .tray, .many, footer, .head, header, input, select, textarea'
const SCROLLS =
  '.dialog > .in, .card > .in, .fcbox, .side:not(.tray), .page:not(.tasks), .scroll, .lists, .board, .agenda, .year'
const DISTANCE_TO_THE_BOTTOM = 52
const MOST_STEPS = 20
const EDGE_OF_THE_PANEL = 8

const fixedButtonsNear = (page, box, left) => {
  const right = left + box.offsetWidth
  return [...page.querySelectorAll(BUTTONS)]
    .filter(element => !box.contains(element) && !element.closest(SCROLLS))
    .map(element => placeOf(element))
    .filter(place => place.width && place.left < right + 8 && place.right > left - 8)
}

const stepOver = (buttons, lowestTop, height) => {
  let top = lowestTop
  for (let step = 0; step < MOST_STEPS; step++) {
    const hit = buttons.find(place => place.top < top + height + 12 && place.bottom > top - 4)
    if (!hit) {
      break
    }
    top = hit.top - 12 - height
  }
  return top
}

// They go up when a button that does not scroll is in their way: the bar of the phone, the foot of a window.
const putMessages = (page, box) => {
  if (!box.children.length) {
    return
  }
  const gap = gapOf(box)
  const whole = placeOf(page)
  const panel = box.matches('.in-panel') && page.querySelector('.side')
  if (panel) {
    const { left, right, bottom } = placeOf(panel)
    box.style.width = `${right - left - 2 * EDGE_OF_THE_PANEL}px`
    box.style.left = `${left - whole.left + EDGE_OF_THE_PANEL}px`
    box.style.top = `${bottom - whole.top - EDGE_OF_THE_PANEL - box.offsetHeight}px`
    return
  }
  box.style.width = ''
  const hasWindow = !!page.querySelector('.veil')
  const stage = (!hasWindow && page.querySelector('.stage')) || page
  const middle = placeOf(stage)
  const centered = middle.left + (middle.width - box.offsetWidth) / 2
  const left = Math.max(whole.left + gap, Math.min(centered, whole.right - gap - box.offsetWidth))

  const lowestTop = whole.bottom - DISTANCE_TO_THE_BOTTOM - box.offsetHeight
  const freeTop = stepOver(fixedButtonsNear(page, box, left), lowestTop, box.offsetHeight)
  const top = freeTop < whole.top + gap ? lowestTop : freeTop
  box.style.left = `${left - whole.left}px`
  box.style.top = `${top - whole.top}px`
}

const classOf = message => {
  if (message.isError) {
    return 'bad'
  }
  return message.isLong ? 'long' : ''
}

/** `isInPanel`: only the newest one, at the lower end of the panel at the side. There it lies on none of the days. */
export function Messages({ messages, onUndo, isInPanel }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const box = ref.current
    const page = box.closest('.wd')
    const put = () => putMessages(page, box)
    put()
    const watch = new ResizeObserver(put)
    watch.observe(page)
    watch.observe(box)
    const card = page.querySelector('.pop, .sheet, .dialog, .tray')
    if (card) {
      watch.observe(card)
    }
    return () => watch.disconnect()
  })
  return (
    <div aria-live="polite" className={`toasts ${isInPanel ? 'in-panel' : ''}`} ref={ref}>
      {(isInPanel ? messages.slice(-1) : messages).map(message => (
        <p className={classOf(message)} key={message.id}>
          <span>{message.text}</span>
          {message.undoId && (
            <button onClick={() => onUndo(message.undoId)} type="button">
              Undo
            </button>
          )}
        </p>
      ))}
    </div>
  )
}
