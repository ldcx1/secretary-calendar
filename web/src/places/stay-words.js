// The words for a time at another place: "Studio 11:00–19:00", "Mon to Fri", "5 to 9 Jan".
import { addDays, DAYS, dayMonth, dayShort, fromToText, timeText } from '../time.js'
import { placeText, tellingPlaces } from './place-of-day.js'

const DAY_BEGINS = '00:00'
export const DAY_ENDS = '24:00'
const NO_PLACE = 'No place'

export const nameOfPlace = (places, id) => places[id]?.name || NO_PLACE

export const hoursText = ([from, to]) => {
  if (from === DAY_BEGINS) {
    return `until ${timeText(to)}`
  }
  return to === DAY_ENDS ? `from ${timeText(from)}` : fromToText(from, to)
}

export const nameOfStay = (stay, places) => {
  const hours = stay.hours ? ` ${hoursText(stay.hours)}` : ''
  return stay.name || nameOfPlace(places, stay.place) + hours
}

export const daysText = (first, last) => {
  if (first === last) {
    return dayShort(first)
  }
  const isOneMonth = first.slice(0, 7) === last.slice(0, 7)
  return `${isOneMonth ? +first.slice(8) : dayMonth(first)} to ${dayMonth(last)}`
}

const shortName = number => DAYS[number].slice(0, 3)

/** "Mon to Fri", or "each Tue, Thu". */
export const weekdayWords = numbers => {
  const isInARow = numbers.length > 2 && numbers.at(-1) - numbers[0] === numbers.length - 1
  return isInARow
    ? `${shortName(numbers[0])} to ${shortName(numbers.at(-1))}`
    : `each ${numbers.map(shortName).join(', ')}`
}

/** The days of the week of a stay, or nothing when it has all of them. */
export const weekdaysText = ({ first, last, week }) => {
  const isLongerThanAWeek = addDays(first, 6) < last
  const numbers = week.flatMap((parts, number) => (parts ? [number] : []))
  return numbers.length === week.length || !isLongerThanAWeek ? '' : weekdayWords(numbers)
}

/** Days beside each other that differ alone, and in the same way, are one thing for the eye. */
export const runsOfDays = days => {
  const runs = []
  for (const { day, parts } of days) {
    const run = runs.at(-1)
    const goesOn = run && addDays(run.days.at(-1), 1) === day && JSON.stringify(run.parts) === JSON.stringify(parts)
    if (goesOn) {
      run.days.push(day)
    } else {
      runs.push({ days: [day], parts })
    }
  }
  return runs
}

/** "Studio 11:00–15:00" for a day that begins and ends at home. */
export const nameOfRun = ({ parts }, places) => {
  const telling = tellingPlaces({ parts })
  if (telling.length === 1 && parts.length > 1) {
    const [[from, place]] = telling
    return `${nameOfPlace(places, place)} ${hoursText([from, parts.at(-1)[0]])}`
  }
  return placeText({ parts }, places) || NO_PLACE
}

export const colorOfRun = ({ parts }, places) => {
  const place = tellingPlaces({ parts }).find(([, id]) => places[id])
  return place ? places[place[1]].color : 'gray'
}
