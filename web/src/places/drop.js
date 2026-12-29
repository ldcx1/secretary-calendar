// The calendar library brings a place from the panel to a day of the grid. The year is no part of the library, so it looks
// itself where the hand lets go.
import { useEffect, useRef } from 'react'
import { dayAt } from '../grid/pick-days.js'

const PULLED_OUT = '.wd > .place'

export const useDropOfPlace = (box, onDrop) => {
  const latest = useRef(null)
  latest.current = onDrop
  useEffect(() => {
    let held = null
    const press = event => {
      held = event.target.closest?.('[data-place]')
    }
    const letGo = event => {
      const isPulled = held && !!document.querySelector(PULLED_OUT)
      const day = isPulled && box.current && dayAt(box.current, event)
      if (day) {
        latest.current(JSON.parse(held.dataset.place).id, day)
      }
      held = null
    }
    addEventListener('pointerdown', press, true)
    addEventListener('pointerup', letGo, true)
    return () => {
      removeEventListener('pointerdown', press, true)
      removeEventListener('pointerup', letGo, true)
    }
  }, [])
}
