// A wheel or two fingers on a trackpad. Two fingers never go straight, so the strip follows only the direction in which
// they go most. Shift and the wheel of a mouse go one day further with each step of the wheel.
const NEW_MOVE_AFTER = 200 // milliseconds
const KEEPS = 0.8 // How much of the way before still counts.
const TURNS_AT = 2 // The other direction must be this much stronger.
const STEP_OF_A_MOUSE = 50 // pixels
const LINE = 32 // pixels

const inPixels = event => {
  const pixels = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : LINE
  return { x: event.deltaX * pixels, y: event.deltaY * pixels }
}

export const followWheel = (scroller, { isOn, onStart, onStep }) => {
  let way = { x: 0, y: 0 }
  let isSideways = false
  let last = 0

  const noteWay = ({ x, y }, time) => {
    const kept = time - last < NEW_MOVE_AFTER ? KEEPS : 0
    last = time
    way = { x: way.x * kept + Math.abs(x), y: way.y * kept + Math.abs(y) }
    const [same, other] = isSideways ? [way.x, way.y] : [way.y, way.x]
    if (other > same * (kept ? TURNS_AT : 1)) {
      isSideways = !isSideways
    }
  }

  const onWheel = event => {
    const isZoom = event.ctrlKey || event.metaKey
    if (isZoom || !isOn()) {
      return
    }
    const { x, y } = inPixels(event)
    if (event.shiftKey && Math.abs(x || y) >= STEP_OF_A_MOUSE) {
      event.preventDefault()
      onStep(Math.sign(x || y))
      return
    }
    onStart()
    noteWay({ x, y }, event.timeStamp)
    const goesTwoWays = x !== 0 && y !== 0
    if (goesTwoWays) {
      event.preventDefault()
      scroller.scrollBy(isSideways ? { left: x, behavior: 'instant' } : { top: y, behavior: 'instant' })
    }
  }
  scroller.addEventListener('wheel', onWheel, { passive: false })
  return { destroy: () => scroller.removeEventListener('wheel', onWheel) }
}
