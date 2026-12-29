// Hermes draws the page larger or smaller with the CSS property "zoom". Then a box that the browser measures is in pixels
// of the screen, and `left`, `width` and `scrollTop` are in pixels of the page. All that is here is in pixels of the page.

// Each window keeps this gap to the sides of the page. style/base.css and style/phone.css have the same numbers (--g).
export const gapOf = element => (element.closest('.phone') ? 12 : 16)

const measuredZoom = page => page.getBoundingClientRect().width / page.offsetWidth || 1

export const zoomOf = element => element.currentCSSZoom ?? measuredZoom(element.closest('.wd'))

/** A pixel of the screen, in pixels of the page. The browser draws a size that is a multiple of it without rounding. */
export const wholePixelOf = element => {
  // On a screen with two or three pixels for each one, half a pixel is still a fraction for the browser.
  const pixels = Number.isInteger(devicePixelRatio) ? 1 : devicePixelRatio
  return 1 / (zoomOf(element) * pixels)
}

const divided = (box, zoom) => ({
  left: box.left / zoom,
  top: box.top / zoom,
  right: box.right / zoom,
  bottom: box.bottom / zoom,
  width: box.width / zoom,
  height: box.height / zoom,
})

/** Where an element is in the window. Whoever measures many of them measures the zoom only once. */
export const placeOf = (element, zoom = zoomOf(element)) => divided(element.getBoundingClientRect(), zoom)

/** Where a hand is in the window. */
export const pointOf = (event, element) => {
  const zoom = zoomOf(element)
  return { x: event.clientX / zoom, y: event.clientY / zoom }
}

/** Where an element is on the page. */
export const boxOf = (element, page) => {
  const { left, top, width, height } = placeOf(element)
  const frame = placeOf(page)
  return { x: left - frame.left, y: top - frame.top, w: width, h: height }
}

/** The part of the page that you see: a keyboard, the edge of the window or a zoom with two fingers can hide the rest. */
export const visiblePart = page => {
  const zoom = zoomOf(page)
  const { left, top, right, bottom } = placeOf(page, zoom)
  const screen = window.visualViewport ?? { offsetLeft: 0, offsetTop: 0, width: innerWidth, height: innerHeight }
  return {
    left: Math.max(left, screen.offsetLeft / zoom),
    top: Math.max(top, screen.offsetTop / zoom),
    right: Math.min(right, (screen.offsetLeft + screen.width) / zoom),
    bottom: Math.min(bottom, (screen.offsetTop + screen.height) / zoom),
  }
}
