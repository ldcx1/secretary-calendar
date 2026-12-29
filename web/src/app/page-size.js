import { useEffect, useState } from 'react'
import { placeOf, zoomOf } from '../ui/box.js'

const NARROW_BELOW = 680
const WIDE_FROM = 1040
// A phone on its side is low. An upright one is it too while its keyboard is open, because Hermes makes the page smaller.
const LOW_BELOW = 480
const LEAST_WIDTH_ON_ITS_SIDE = 560

// The size of the page decides the layout, not the size of the window: Hermes has a bar of its own beside it.
export const usePageSize = page => {
  const [narrow, setNarrow] = useState(false)
  const [wide, setWide] = useState(false)
  const [turned, setTurned] = useState(false)
  useEffect(() => {
    const measure = () => {
      const { clientWidth: width = 0, clientHeight: height = 0 } = page.current || {}
      const isTurnedPhone = height < LOW_BELOW && width >= LEAST_WIDTH_ON_ITS_SIDE && width < WIDE_FROM
      setNarrow(width < NARROW_BELOW || isTurnedPhone)
      setWide(width >= WIDE_FROM)
      setTurned(isTurnedPhone)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(page.current)
    return () => watch.disconnect()
  }, [])
  return { narrow, turned, wide }
}

const heightOfKeyboard = (page, screen) => {
  const isZoomed = screen.scale > 1.01
  if (isZoomed) {
    return 0
  }
  const hidden = placeOf(page).bottom - (screen.offsetTop + screen.height) / zoomOf(page)
  return Math.max(0, Math.round(hidden))
}

// The style takes from --keys how much of the page the keyboard of a phone covers. Hermes makes its page smaller
// itself: then this is 0.
export const useKeyboardHeight = page => {
  useEffect(() => {
    const screen = window.visualViewport
    if (!screen) {
      return undefined
    }
    const measure = () => page.current?.style.setProperty('--keys', `${heightOfKeyboard(page.current, screen)}px`)
    screen.addEventListener('resize', measure)
    screen.addEventListener('scroll', measure)
    return () => {
      screen.removeEventListener('resize', measure)
      screen.removeEventListener('scroll', measure)
    }
  }, [])
}
