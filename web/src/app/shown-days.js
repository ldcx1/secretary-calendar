// Which days stand on the page. `day` is the one that you chose, and the page begins where its view says: a week begins on
// your first day of the week. When you scroll to the side, the page begins at any day, until you choose a day again.
import { useRef, useState } from 'react'
import { addLanes } from '../grid/lanes.js'
import { firstOf, goesByDays, lastOf, turnPage } from './views.js'

const nearest = (day, first, last) => {
  if (day < first) {
    return first
  }
  return day > last ? last : day
}

export const useShownDays = ({ day, setDay, view, setView, settings }) => {
  const [scrolledTo, setScrolledTo] = useState(null)
  const newest = useRef(null) // the first day, also when a second step comes before the page is drawn again
  if (!day) {
    return { setDay, setView }
  }
  const firstDayOfWeek = settings.first_day
  const first = scrolledTo ?? firstOf(view, day, firstDayOfWeek)
  const last = lastOf(view, first)
  newest.current = first
  const chooseDay = next => {
    setScrolledTo(null)
    setDay(next)
  }
  const beginWith = next => {
    newest.current = next
    setScrolledTo(next)
    setDay(current => nearest(current, next, lastOf(view, next)))
  }
  const turn = direction => chooseDay(turnPage({ view, day, first }, firstDayOfWeek, direction))
  return {
    first,
    last,
    setDay: chooseDay,
    setView: next => {
      setScrolledTo(null)
      setView(next)
    },
    beginWith,
    turn,
    /** One day further, or one page where the days do not stand beside each other. */
    step: direction => (goesByDays(view) ? beginWith(addLanes(newest.current, direction, view)) : turn(direction)),
  }
}
