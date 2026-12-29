// A pull over the hours of some days, in the mode "Places". For the calendar library it is one long time from the first
// day to the last one. Here it is a rectangle: the same hours on each of these days.
import { addDays, clockOf, minuteOf, MINUTES_OF_A_DAY, toWall } from '../time.js'
import { placeOf } from '../ui/box.js'
import { DAY_ENDS, daysText, hoursText } from '../places/stay-words.js'
import { element } from './draw.js'

const STEP = 15 // minutes, as in options.js
const DAY_LENGTH = 10
const dayOf = wall => wall.slice(0, DAY_LENGTH)
const endOf = minute => (minute >= MINUTES_OF_A_DAY ? DAY_ENDS : clockOf(minute))

export const spanOf = ({ start, end, allDay }) => {
  if (allDay) {
    return { first: dayOf(toWall(start)), last: addDays(dayOf(toWall(end)), -1), hours: null }
  }
  const [from, to] = [toWall(start), toWall(end)]
  const isMidnight = minuteOf(to) === 0
  const last = isMidnight ? addDays(dayOf(to), -1) : dayOf(to)
  const [begin, finish] = [minuteOf(from), isMidnight ? MINUTES_OF_A_DAY : minuteOf(to)]
  // From the lower left to the upper right: the first day has the later hour.
  const isUpwards = last > dayOf(from) && begin >= finish
  const hours = isUpwards ? [clockOf(finish - STEP), endOf(begin + STEP)] : [clockOf(begin), endOf(finish)]
  return { first: dayOf(from), last, hours }
}

const boxOver = (track, { first, last, hours }) => {
  const laneOf = day => track.querySelector(`.ln[data-date="${day}"]`)
  const [firstLane, lastLane] = [laneOf(first), laneOf(last)]
  if (!firstLane || !lastLane) {
    return null
  }
  const page = placeOf(track)
  const [begin, end] = [placeOf(firstLane), placeOf(lastLane)]
  const [from, to] = [minuteOf(hours[0]), hours[1] === DAY_ENDS ? MINUTES_OF_A_DAY : minuteOf(hours[1])]
  const heightOfAMinute = begin.height / MINUTES_OF_A_DAY
  return {
    left: `${begin.left - page.left}px`,
    width: `${end.right - begin.left}px`,
    top: `${begin.top - page.top + from * heightOfAMinute}px`,
    height: `${(to - from) * heightOfAMinute}px`,
  }
}

export const makeSweep = box => {
  let shown = null
  const hide = () => {
    shown?.remove()
    shown = null
  }
  const begin = color => {
    shown = element('div', `sweep c-${color}`, element('b', ''))
    box.querySelector('.track').append(shown)
    addEventListener('pointerup', hide, { once: true })
    addEventListener('touchend', hide, { once: true })
    addEventListener('touchcancel', hide, { once: true })
  }
  return {
    hide,
    show(span, color) {
      const place = span.hours && boxOver(box.querySelector('.track'), span)
      if (!place) {
        hide()
        return
      }
      if (!shown) {
        begin(color)
      }
      Object.assign(shown.style, place)
      shown.firstChild.textContent = `${daysText(span.first, span.last)}, ${hoursText(span.hours)}`
    },
  }
}
