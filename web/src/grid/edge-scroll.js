// Something that you pull to an edge of the grid: the hours scroll, or the next day comes in. This works for all that
// can be pulled: a block, a new one, a thing from the panel at the side, and the head of a frame (hold.js).
import { pointOf } from '../ui/box.js'

const EDGE = 40 // pixels
const EDGE_OF_A_SWEEP = 14 // The last hour that you see is often the one where a sweep must end.
const SPEED = 0.6 // pixels in a millisecond, at the edge itself
// Milliseconds. What only goes past an edge does not scroll.
const HOURS_AFTER = 200
const FIRST_DAY_AFTER = 450
const NEXT_DAY_AFTER = 700
const PULLED = '.ev.drag, .ev.mirror, .held'

// From -1 at the start to 1 at the end, and 0 between the two edges.
const nearness = (place, [start, end], edge) => {
  const before = (start + edge - place) / edge
  const after = (place - end + edge) / edge
  if (before > 0) {
    return -Math.min(1, before)
  }
  return after > 0 ? Math.min(1, after) : 0
}

export const scrollAtTheEdge = ({ box, scroller, hoursBox, onNextDay }) => {
  let pointer = null
  let frame = 0
  let last = 0
  let atEdge = { x: 0, y: 0 } // for how long
  let startsAtEdge = null // The hand took the thing at an edge. That is no wish to go on.

  // A month has no hours and no strip of days, so nothing scrolls there.
  const isPulling = () => !!pointer && box.matches('.lanes') && !!box.querySelector(PULLED)

  const wayOut = () => {
    const { left, right, top, bottom, sideEdge } = hoursBox()
    const isBeside = pointer.x < left - EDGE || pointer.x > right + EDGE
    const isAbove = pointer.y < top
    const edge = box.querySelector('.sweep') ? EDGE_OF_A_SWEEP : EDGE
    return {
      x: isBeside ? 0 : nearness(pointer.x, [left, right], sideEdge),
      y: isBeside || isAbove ? 0 : nearness(pointer.y, [top, bottom], edge),
    }
  }

  const waited = (axis, way, passed) => {
    startsAtEdge[axis] = startsAtEdge[axis] && way !== 0
    return way && !startsAtEdge[axis] ? atEdge[axis] + passed : 0
  }

  const follow = time => {
    frame = 0
    if (!isPulling()) {
      startsAtEdge = null
      return
    }
    const way = wayOut()
    if (!startsAtEdge) {
      startsAtEdge = { x: way.x !== 0, y: way.y !== 0 }
      atEdge = { x: 0, y: 0 }
      last = time
    }
    const passed = time - last
    last = time
    atEdge = { x: waited('x', way.x, passed), y: waited('y', way.y, passed) }
    if (atEdge.y > HOURS_AFTER) {
      scroller.scrollTop += way.y * SPEED * passed
    }
    if (atEdge.x > FIRST_DAY_AFTER) {
      atEdge.x = FIRST_DAY_AFTER - NEXT_DAY_AFTER
      onNextDay(Math.sign(way.x))
    }
    frame = requestAnimationFrame(follow)
  }

  const isDown = event => event.pointerType === 'touch' || event.buttons > 0
  const onMove = event => {
    pointer = isDown(event) ? pointOf(event, box) : null
    if (!frame && isPulling()) {
      frame = requestAnimationFrame(follow)
    }
  }
  const onEnd = () => {
    pointer = null
  }

  const listeners = { pointermove: onMove, pointerup: onEnd, pointercancel: onEnd }
  Object.entries(listeners).forEach(([name, listener]) => addEventListener(name, listener, true))
  return {
    isPulling,
    destroy: () => {
      cancelAnimationFrame(frame)
      Object.entries(listeners).forEach(([name, listener]) => removeEventListener(name, listener, true))
    },
  }
}
