// A day as a person writes it: "24", "24 dec", "Thu 24 Dec 2027", "dec 24", "24.12.", "24/12/27", "2027-12-24", "fri",
// "today". A day comes before its month, as everywhere in the calendar.
import { addDays, addMonths, DAYS, toDay, weekday } from '../time.js'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const NEAR = { today: 0, tomorrow: 1, yesterday: -1 }
const WEEKDAY_BEFORE = /^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*[.,]?\s+(?=\S)/

const DAY = String.raw`(?<day>\d{1,2})(?:st|nd|rd|th)?`
const MONTH_IN_WORDS = String.raw`(?<name>[a-z]{3,})\.?`
const YEAR = String.raw`(?<year>\d{4}|\d{2})`
const FORMS = [
  /^(?<year>\d{4})-(?<month>\d{1,2})-(?<day>\d{1,2})$/,
  new RegExp(`^${DAY}\\.?$`),
  new RegExp(`^${DAY}[./ -](?<month>\\d{1,2})(?:[./ -]${YEAR}|\\.)?$`),
  new RegExp(`^${DAY}\\.?\\s*${MONTH_IN_WORDS}(?:,?\\s+${YEAR})?$`),
  new RegExp(`^${MONTH_IN_WORDS}\\s*${DAY}(?:,?\\s+${YEAR})?$`),
]

const THIS_CENTURY = 2000
const YEARS_TO_LOOK = 9 // The 29th of February does not come each year.

const twoDigits = number => String(number).padStart(2, '0')
const realDay = (year, month, day) => {
  const text = `${year}-${twoDigits(month)}-${twoDigits(day)}`
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && toDay(date) === text ? text : null
}

const findNearest = (dayOfStep, today, direction) => {
  for (let step = 0; step < YEARS_TO_LOOK; step++) {
    const day = dayOfStep(step * direction)
    if (day && (day === today || day > today === direction > 0)) {
      return day
    }
  }
  return null
}

const nearestWeekday = (text, today, direction) => {
  const wanted = DAYS.findIndex(name => text.length > 2 && name.toLowerCase().startsWith(text))
  if (wanted < 0) {
    return null
  }
  const distance = ((wanted - weekday(today)) * direction + 7) % 7
  return addDays(today, distance * direction)
}

const monthOf = ({ month, name }) => {
  if (month) {
    return Number(month)
  }
  return name ? MONTHS.indexOf(name.slice(0, 3)) + 1 : null
}

const dayInParts = (found, today, direction) => {
  const day = Number(found.day)
  const month = monthOf(found)
  const year = Number(today.slice(0, 4))
  if (found.year) {
    const given = Number(found.year)
    return realDay(found.year.length === 2 ? THIS_CENTURY + given : given, month, day)
  }
  if (month === null) {
    const first = `${today.slice(0, 7)}-01`
    const inMonth = step => realDay(...addMonths(first, step).split('-').slice(0, 2).map(Number), day)
    return findNearest(inMonth, today, direction)
  }
  return findNearest(step => realDay(year + step, month, day), today, direction)
}

/** Without a year it is the next such day, or the last one with `isPast`. A text that names no day gives null. */
export const readDay = (text, today, { isPast = false } = {}) => {
  const typed = text.trim().toLowerCase().replace(/\s+/g, ' ')
  const direction = isPast ? -1 : 1
  if (typed in NEAR) {
    return addDays(today, NEAR[typed])
  }
  const onlyDate = typed.replace(WEEKDAY_BEFORE, '')
  const found = FORMS.map(form => onlyDate.match(form)).find(Boolean)
  return found ? dayInParts(found.groups, today, direction) : nearestWeekday(typed, today, direction)
}
