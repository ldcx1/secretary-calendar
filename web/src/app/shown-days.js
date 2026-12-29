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

// `isSeen`: the strip stands at this day already. To send it there would take it back from a hand that goes on.
const NOT_SCROLLED = { to: null, isSeen: false }

export const useShownDays = ({ day, now, setDay, view, setView, settings }) => {
  const [scrolled, setScrolled] = useState(NOT_SCROLLED)
  const newest = useRef(null) // the first day, also when a second step comes before the page is drawn again
  if (!day) {
    return { setDay, setView }
  }
  const calendar = { firstDayOfWeek: settings.first_day, today: now.slice(0, 10) }
  const first = scrolled.to ?? firstOf(view, day, calendar)
  const last = lastOf(view, first)
  newest.current = first
  const chooseDay = next => {
    setScrolled(NOT_SCROLLED)
    setDay(next)
  }
  const beginWith = (next, isSeen) => {
    newest.current = next
    setScrolled({ to: next, isSeen })
    setDay(current => nearest(current, next, lastOf(view, next)))
  }
  const turn = direction => chooseDay(turnPage({ view, day, first }, calendar, direction))
  return {
    first,
    last,
    isSeen: scrolled.isSeen,
    setDay: chooseDay,
    setView: next => {
      setScrolled(NOT_SCROLLED)
      setView(next)
    },
    /** The strip has scrolled to this day. */
    sayFirst: next => beginWith(next, true),
    turn,
    /** One day further, or one page where the days do not stand beside each other. */
    step: direction =>
      goesByDays(view) ? beginWith(addLanes(newest.current, direction, view), false) : turn(direction),
  }
}
