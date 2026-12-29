// The strip of days scrolls to the side, as far as you want. Only the lanes that you see and some on both sides of them
// are drawn: `from` is the first one. When you come near the last drawn lane, the drawn part moves on, and the strip
// itself stays where it is. So the page of a phone goes on with its own speed.
//
// `drawFrom(lane)` draws the lanes from there on. `onFirst(lane)` says which lane is the first one that you see, and
// `onRest` that the strip stands still at another day than before.
import { wholePixelOf } from '../ui/box.js'

const HALF = 400 // Lanes on both sides of the middle. After such a way the strip begins again around the day you see.
const NEAR_THE_END = 40 // lanes
const LEAST_RAIL = 40 // Pixels for the names of the hours. They also take the pixels that no lane can have.
const REST_AFTER = 120 // Milliseconds. Before that, the hand or the page can still go on.
const GOES_ON_AFTER = 48 // pixels: a shorter pull goes back to the day where it began.
const FINGER_GOES_AFTER = 6 // Pixels. Before that, nobody knows whether it goes up or to the side.
const SIDE = 3 // Pixels that the colour of a place leaves free on each side of a day.
const LEAST_PART = 1 / 64 // The browser counts in such parts of a pixel, and it cuts off the rest.

const wantsNoMovement = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** The browser rounds the edges of each box for itself. With whole pixels, a head and its lane end at the same one. */
const inWhole = pixel => ({
  atMost: length => Math.floor(length / pixel + LEAST_PART) * pixel,
  near: length => Math.max(1, Math.round(length / pixel)) * pixel,
})

export const makeStrip = ({ box, scroller, drawFrom, isPulling, onFirst, onRest }) => {
  let shape = { visible: 1, beside: 1 }
  let room = 0 // the width of the page, in pixels
  let pixel = 1 // All sizes are a multiple of it: wholePixelOf in ui/box.js.
  let width = 0 // of a lane, in pixels
  let begin = 0 // the lane at the left end of the strip
  let from = 0
  let first = 0
  let goal = null // The lane to which the page scrolls by itself.
  let restedAt = 0
  let isTouched = false
  let touchedAt = null // Where the finger came down, until it is clear where it goes.
  let isOn = false
  let timer = 0
  let frame = 0

  const setSizes = sizes => {
    for (const [name, pixels] of Object.entries(sizes)) {
      box.style.setProperty(`--${name}`, `${pixels + (pixel * LEAST_PART) / 2}px`)
    }
  }
  const pixelsOf = lane => (lane - begin) * width
  const position = () => begin + scroller.scrollLeft / width

  const draw = lane => {
    from = lane
    setSizes({ from: pixelsOf(from) })
    drawFrom(from)
  }
  // Each drawing costs time, so it waits until some of the lanes on one side are used up.
  const drawAround = lane => {
    const moved = Math.abs(lane - shape.beside - from)
    if (moved > shape.beside / 3 && !isPulling()) {
      draw(lane - shape.beside)
    }
  }
  const drawBeforeTheEnd = at => {
    const before = Math.floor(at) - from
    const after = from + shape.visible + 2 * shape.beside - Math.ceil(at + shape.visible)
    if (Math.min(before, after) < shape.beside / 2) {
      drawAround(Math.round(at))
    }
  }

  // The strip has two ends, and the days have none. What is pulled needs the lanes where it is.
  const mustBeginAgain = lane => Math.abs(lane - begin - HALF) > HALF - NEAR_THE_END && !isPulling()
  const jump = lane => {
    goal = null
    first = lane
    restedAt = lane
    if (mustBeginAgain(lane)) {
      begin = lane - HALF
      draw(lane - shape.beside)
    } else {
      drawAround(lane)
    }
    scroller.scrollLeft = pixelsOf(lane)
  }
  const glide = lane => {
    if (wantsNoMovement()) {
      jump(lane)
      return
    }
    goal = lane
    scroller.scrollTo({ left: pixelsOf(lane), behavior: 'smooth' })
    restSoon()
  }

  // A pull that stops between two days goes on in its own direction to the edge of a day.
  const edgeAfter = at => {
    const part = Math.min(GOES_ON_AFTER / width, 0.5)
    return at > restedAt ? Math.ceil(at - part) : Math.floor(at + part)
  }
  const isAt = (lane, at) => Math.abs(at - lane) * width < 1
  const rest = () => {
    if (!isOn || isTouched || !scroller.clientWidth) {
      return
    }
    const at = position()
    const nearest = Math.round(at)
    if (goal !== null && !isAt(goal, at)) {
      scroller.scrollLeft = pixelsOf(goal) // Something stopped the way to it.
      return
    }
    if (!isAt(nearest, at)) {
      glide(edgeAfter(at))
      return
    }
    goal = null
    say(nearest)
    const isOther = nearest !== restedAt
    restedAt = nearest
    if (mustBeginAgain(nearest)) {
      jump(nearest)
    } else {
      drawAround(nearest)
    }
    if (isOther) {
      onRest()
    }
  }
  // A busy page hears late of the hand, but always before it draws. So the last look is just before the next drawing.
  const restSoon = () => {
    stopWaiting()
    timer = setTimeout(() => {
      frame = requestAnimationFrame(rest)
    }, REST_AFTER)
  }
  const stopWaiting = () => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
  }
  const say = lane => {
    if (lane !== first) {
      first = lane
      onFirst(lane)
    }
  }

  const onScroll = () => {
    if (!isOn) {
      return
    }
    const at = position()
    drawBeforeTheEnd(at)
    if (goal === null) {
      say(Math.round(at))
    }
    restSoon()
  }
  const takeOver = () => {
    goal = null
    scroller.classList.remove('by-finger')
    restSoon()
  }

  const pointOfTouch = ({ touches: [touch] }) => ({ x: touch.clientX, y: touch.clientY })
  // Only a finger that goes to the side stops at a day. A swipe up is never quite straight, and the browser would take
  // its little way to the side as a wish for the next day.
  const onTouchMove = event => {
    if (!touchedAt) {
      return
    }
    const { x, y } = pointOfTouch(event)
    const [aside, up] = [Math.abs(x - touchedAt.x), Math.abs(y - touchedAt.y)]
    if (Math.max(aside, up) > FINGER_GOES_AFTER) {
      touchedAt = null
      scroller.classList.toggle('by-finger', aside > up)
    }
  }
  const onTouchEnd = event => {
    isTouched = event.touches.length > 0
    restSoon()
  }
  // What the finger does goes to the element where it began. New data take that block out of the page, and then the
  // scroller hears nothing more of the finger.
  const onTouchStart = event => {
    isTouched = true
    touchedAt = pointOfTouch(event)
    takeOver()
    event.target.addEventListener('touchmove', onTouchMove, { passive: true })
    event.target.addEventListener('touchend', onTouchEnd, { passive: true })
    event.target.addEventListener('touchcancel', onTouchEnd, { passive: true })
  }

  scroller.addEventListener('scroll', onScroll, { passive: true })
  // The head of a frame keeps its touches for itself (hold.js), so this looks before it.
  scroller.addEventListener('touchstart', onTouchStart, { passive: true, capture: true })

  return {
    takeOver,
    /** The page can have another width. */
    measure(wasHidden) {
      const nextPixel = wholePixelOf(scroller)
      if (room === scroller.clientWidth && pixel === nextPixel && !wasHidden) {
        return
      }
      room = scroller.clientWidth
      pixel = nextPixel
      const { atMost, near } = inWhole(pixel)
      width = Math.max(1, atMost((room - LEAST_RAIL) / shape.visible))
      const drawn = shape.visible + 2 * shape.beside
      const rail = atMost(room - shape.visible * width)
      setSizes({ lane: width, rail, drawn: drawn * width, strip: rail + (2 * HALF + drawn) * width })
      box.style.setProperty('--side', `${near(SIDE)}px`)
      setSizes({ from: pixelsOf(from) })
      scroller.scrollLeft = pixelsOf(goal ?? first)
    },
    /** Another view: nothing of the old lanes stays. */
    begin(nextShape, lane) {
      isOn = true
      room = 0
      shape = nextShape
      begin = lane - HALF
      first = lane
      goal = null
      restedAt = lane
      this.measure()
      draw(lane - shape.beside)
      scroller.scrollLeft = pixelsOf(lane)
    },
    goTo(lane) {
      if (lane === (goal ?? first)) {
        return
      }
      first = lane
      const isDrawn = Math.abs(lane - position()) <= shape.beside
      if (isDrawn && !mustBeginAgain(lane)) {
        glide(lane)
      } else {
        jump(lane)
      }
    },
    /** While something is pulled, the strip ends at the drawn lanes. */
    stepWhilePulling(direction) {
      const lane = (goal ?? first) + direction
      const last = from + 2 * shape.beside
      if (lane >= from && lane <= last) {
        glide(lane)
      }
    },
    stop() {
      isOn = false
      goal = null
    },
    width: () => width,
    destroy: stopWaiting,
  }
}
