// The calendar library brings a place from the panel to a cell of the grid. The heads of the days and the year are no part
// of the library, so the page looks itself where the hand lets go.
import { useEffect, useRef } from 'react'
import { wasStopped, watchEscape } from '../grid/escape.js'
import { dayAt, markDays } from '../grid/pick-days.js'

const PULLED_OUT = '.wd > .place'

export const headAt = (root, { clientX, clientY }) => {
  const heads = document.elementsFromPoint(clientX, clientY).map(node => node.closest?.('.hd[data-date]'))
  return heads.find(head => head && root.contains(head))?.dataset.date || null
}

/** `below` finds the day under the hand. `onHover` gets the place and this day, or nothing when no day is there. */
export const useDropOfPlace = (box, { below = dayAt, onDrop, onHover }) => {
  const latest = useRef(null)
  latest.current = { onDrop, onHover }
  useEffect(() => {
    let held = null
    let over = null
    const hover = day => {
      if (day === over) {
        return
      }
      over = day
      markDays(box.current, day ? [day] : [])
      latest.current.onHover?.(day ? { place: JSON.parse(held.dataset.place), day } : null)
    }
    const press = event => {
      held = event.target.closest?.('[data-place]')
      if (held) {
        watchEscape(() => hover(null))
      }
    }
    const pull = event => {
      if (held && !wasStopped() && box.current && document.querySelector(PULLED_OUT)) {
        hover(below(box.current, event))
      }
    }
    const letGo = event => {
      pull(event)
      const [place, day] = [held, over]
      hover(null)
      held = null
      if (day) {
        latest.current.onDrop(JSON.parse(place.dataset.place).id, day)
      }
    }
    const watched = { pointerdown: press, pointermove: pull, pointerup: letGo }
    Object.entries(watched).forEach(([name, listener]) => addEventListener(name, listener, true))
    return () => Object.entries(watched).forEach(([name, listener]) => removeEventListener(name, listener, true))
  }, [])
}
