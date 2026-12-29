// The words for a time at another place: "Studio 11:00–19:00", "Mon to Fri", "5 to 9 Jan".
import { addDays, DAYS, dayMonth, dayMonthLong, dayShort, fromToText, otherYear, timeText, weekday } from '../time.js'
import { placeText, tellingPlaces } from './place-of-day.js'

const DAY_BEGINS = '00:00'
export const DAY_ENDS = '24:00'
/** No place, and you said so. */
export const AWAY = 'Away'

export const nameOfPlace = (places, id) => places[id]?.name || AWAY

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

/** "5 to 9 Jan", and "5 to 9 Jan 2028" when it is not the year of today. */
export const daysText = (first, last) => {
  if (first === last) {
    return dayShort(first) + otherYear(first)
  }
  const end = dayMonth(last) + otherYear(last)
  if (first.slice(0, 7) === last.slice(0, 7)) {
    return `${+first.slice(8)} to ${end}`
  }
  const isOneYear = first.slice(0, 4) === last.slice(0, 4)
  return `${dayMonth(first)}${isOneYear ? '' : otherYear(first)} to ${end}`
}

const DAYS_OF_THE_WEEK = 7
export const EACH_DAY = [...DAYS.keys()]
const shortName = number => DAYS[number].slice(0, 3)

/** "Mon to Fri", "each Tue and Thu", "each day". */
export const weekdayWords = numbers => {
  if (numbers.length === DAYS_OF_THE_WEEK) {
    return 'each day'
  }
  const [last, ...others] = numbers.map(shortName).reverse()
  const isInARow = numbers.length > 2 && numbers.at(-1) - numbers[0] === numbers.length - 1
  if (isInARow) {
    return `${others.at(-1)} to ${last}`
  }
  return `each ${others.length ? `${others.reverse().join(', ')} and ${last}` : last}`
}

const withCapital = text => text[0].toUpperCase() + text.slice(1)
export const longDay = day => dayMonthLong(day) + otherYear(day)

/** `insteadOf`: since when the later normal weeks count that had something else for these days. */
export const insteadText = insteadOf =>
  insteadOf.length ? `, also instead of the week from ${insteadOf.map(longDay).join(' and ')}` : ''

/** "Each Tue and Wed from 2 March: Client" */
export const alwaysText = ({ name, weekdays, first }, insteadOf = []) => {
  return `${withCapital(weekdayWords(weekdays))} from ${longDay(first)}: ${name}${insteadText(insteadOf)}`
}

/** The days of the week that a stay really has: a trip from Tuesday to Wednesday is not on a Friday. */
export const weekdaysIn = ({ first, last, week }) =>
  week.flatMap((parts, number) => {
    const day = addDays(first, (number - weekday(first) + DAYS_OF_THE_WEEK) % DAYS_OF_THE_WEEK)
    return parts && day <= last ? [number] : []
  })

/** The days of the week of a stay, or nothing when it has all of them. */
export const weekdaysText = ({ first, last, week }) => {
  const isLongerThanAWeek = addDays(first, 6) < last
  const numbers = weekdaysIn({ first, last, week })
  return numbers.length === DAYS_OF_THE_WEEK || !isLongerThanAWeek ? '' : weekdayWords(numbers)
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
export const nameOfRun = (run, places) => {
  const { parts } = run
  const telling = tellingPlaces(run)
  if (telling.length === 1 && parts.length > 1) {
    const [[from, place]] = telling
    return `${nameOfPlace(places, place)} ${hoursText([from, parts.at(-1)[0]])}`
  }
  return placeText(run, places) || AWAY
}

export const colorOfRun = ({ parts }, places) => {
  const place = tellingPlaces({ parts }).find(([, id]) => places[id])
  return place ? places[place[1]].color : 'gray'
}
