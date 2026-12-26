// The head of a block that stands behind others: a frame, a task with its subtasks in it, a planned start of an
// agent. For the calendar library such a block is a background, and it does not move a background. So a mouse or a
// finger holds the head here, and the grip at the bottom changes the end.
import { addMinutes, daysBetween, minuteOf, MINUTES_OF_A_DAY, minutesBetween } from '../time.js'

const STEP = 15 // minutes
const LONG_PRESS = 350 // milliseconds, as in options.js
const MOUSE_HOLDS_AFTER = 4 // pixels
const FINGER_SCROLLS_AFTER = 8 // pixels
const CLICK_COMES_WITHIN = 60 // milliseconds

const clamp = (value, least, most) => Math.max(least, Math.min(value, most))

const measure = (grip, part, event) => {
  const element = grip.closest('.fr, .rn')
  const lane = grip.closest('.ln')
  const scroller = grip.closest('.roll')
  return {
    element,
    lane,
    lanes: [...scroller.querySelectorAll('.ln')],
    laneLeft: lane.getBoundingClientRect().left,
    scroller,
    pixelsOfAMinute: element.getBoundingClientRect().height / minutesBetween(part.start, part.end),
    x: event.clientX,
    y: event.clientY + scroller.scrollTop,
  }
}

const scrollAtTheEdge = (scroller, y) => {
  const { bottom, top } = scroller.getBoundingClientRect()
  if (y > bottom - 36) {
    scroller.scrollTop += 10
  } else if (y < top + 24) {
    scroller.scrollTop -= 10
  }
}

const laneAt = ({ lane, lanes }, x) => {
  const isUnder = other => {
    const { left, right } = other.getBoundingClientRect()
    return left <= x && x < right
  }
  return lanes.find(isUnder) || lane
}

const pullEnd = (block, grabbed, { minutes }) => {
  const shortest = STEP - minutesBetween(block.start, block.end)
  const longer = Math.max(minutes, shortest)
  grabbed.element.style.marginBottom = `${-longer * grabbed.pixelsOfAMinute}px`
  return { start: block.start, end: addMinutes(block.end, longer) }
}
const pullBlock = (block, grabbed, { minutes, x }) => {
  const first = minuteOf(block.start)
  const later = clamp(minutes, -first, MINUTES_OF_A_DAY - STEP - first)
  const lane = laneAt(grabbed, x)
  const moved = daysBetween(grabbed.lane.dataset.date, lane.dataset.date) * MINUTES_OF_A_DAY + later
  const right = lane.getBoundingClientRect().left - grabbed.laneLeft
  grabbed.element.style.translate = `${right}px ${later * grabbed.pixelsOfAMinute}px`
  return { start: addMinutes(block.start, moved), end: addMinutes(block.end, moved) }
}
const putBack = ({ element }) => {
  element.style.translate = ''
  element.style.marginBottom = ''
}

// A mouse holds the block as soon as it moves. A finger holds it after a long press: before that it scrolls.
const followPull = (pressed, grabbed, { newTime, onHold, onHint, onEnd }) => {
  const isTouch = pressed.pointerType === 'touch'
  let isHeld = false
  let to = null

  const turnHold = on => {
    isHeld = on
    grabbed.element.classList.toggle('held', on)
    grabbed.element.closest('.fcbox')?.classList.toggle('moving', on)
    onHold(on)
  }
  const timer = isTouch ? setTimeout(() => turnHold(true), LONG_PRESS) : 0

  const move = event => {
    const down = event.clientY + grabbed.scroller.scrollTop - grabbed.y
    const distance = Math.hypot(event.clientX - grabbed.x, down)
    if (!isHeld && isTouch) {
      if (distance > FINGER_SCROLLS_AFTER) {
        stop()
      }
      return
    }
    if (!isHeld) {
      if (distance < MOUSE_HOLDS_AFTER) {
        return
      }
      turnHold(true)
    }
    scrollAtTheEdge(grabbed.scroller, event.clientY)
    const minutes = Math.round(down / grabbed.pixelsOfAMinute / STEP) * STEP
    to = newTime({ minutes, x: event.clientX })
    onHint(to)
  }
  const stop = () => {
    clearTimeout(timer)
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', letGo)
    removeEventListener('pointercancel', cancel)
    removeEventListener('keydown', cancelWithEscape, true)
    if (isHeld) {
      turnHold(false)
      onHint(null)
    }
  }
  const letGo = event => {
    stop()
    onEnd(to, event)
  }
  const cancel = () => {
    stop()
    onEnd(null)
  }
  const cancelWithEscape = event => {
    if (event.key === 'Escape') {
      event.stopPropagation() // For the page, Escape closes the proposal that it shows.
      cancel()
    }
  }
  addEventListener('pointermove', move)
  addEventListener('pointerup', letGo)
  addEventListener('pointercancel', cancel)
  addEventListener('keydown', cancelWithEscape, true)
}

export const hold = (grip, part, { bottom = false, onHint, onMove, onOpen }) => {
  const { block } = part
  let isHeld = false
  let wasHeld = false

  const onHold = on => {
    isHeld = on
    wasHeld = !on
    if (wasHeld) {
      setTimeout(() => {
        wasHeld = false
      }, CLICK_COMES_WITHIN)
    }
  }
  const press = event => {
    if (event.button) {
      return
    }
    wasHeld = false
    const grabbed = measure(grip, part, event)
    const pull = bottom ? pullEnd : pullBlock
    const revert = () => putBack(grabbed)
    const onEnd = (to, released) => {
      if (!to || (to.start === block.start && to.end === block.end)) {
        revert()
        return
      }
      const copy = !bottom && (released.ctrlKey || released.altKey)
      onMove({ ...to, all_day: false }, { revert, el: grabbed.element, copy })
    }
    followPull(event, grabbed, { newTime: moved => pull(block, grabbed, moved), onHold, onHint, onEnd })
  }
  const click = event => {
    event.stopPropagation()
    if (!wasHeld) {
      onOpen(event)
    }
  }
  const preventWhileHeld = event => {
    if (isHeld) {
      event.preventDefault()
    }
  }

  // The calendar library would begin a new block here.
  grip.addEventListener('mousedown', event => event.stopPropagation())
  grip.addEventListener('touchstart', event => event.stopPropagation(), { passive: true })
  grip.addEventListener('touchmove', preventWhileHeld, { passive: false })
  grip.addEventListener('contextmenu', preventWhileHeld)
  grip.addEventListener('pointerdown', press)
  grip.addEventListener('click', click)
}
