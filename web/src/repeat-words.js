// A repeat rule in words: "FREQ=WEEKLY;BYDAY=MO,TH" is "Every week on Monday, Thursday". The server checks the rule.
// This is only for reading.
import { dayMonth, DAYS, monthName } from './time.js'

export const RULE_DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']
const UNITS = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }
const PLACES = ['first', 'second', 'third', 'fourth', 'fifth']

export const partsOf = rule => Object.fromEntries(rule.split(';').map(part => part.split('=')))

const isMondayToFriday = codes => codes.length === 5 && !codes.includes('SA') && !codes.includes('SU')

const placeInWords = place => {
  if (place === -1) {
    return 'last'
  }
  const count = Math.abs(place)
  const name = PLACES[count - 1] || `${count}th`
  return place < 0 ? `${name} last` : name
}

// "MO" is a Monday, "2MO" the second Monday, "-1MO" the last one.
const dayInWords = (code, isShort) => {
  const name = DAYS[RULE_DAYS.indexOf(code.slice(-2))]
  const place = code.slice(0, -2)
  if (place) {
    return `the ${placeInWords(+place)} ${name}`
  }
  return isShort ? name.slice(0, 3) : name
}

const daysInWords = codes => codes.map(code => dayInWords(code, codes.length > 2)).join(', ')

// Of all these days in a month or a year, only some: "the last weekday".
const someOfTheDays = (codes, positions) => {
  const places = positions.split(',').map(place => placeInWords(+place))
  const several = codes.length > 1 ? `of ${daysInWords(codes)}` : daysInWords(codes)
  return `the ${places.join(' and the ')} ${isMondayToFriday(codes) ? 'weekday' : several}`
}

const everyInWords = (parts, unit, interval) => {
  const every = interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`
  if (!parts.BYDAY) {
    return every
  }
  const codes = parts.BYDAY.split(',')
  if (parts.BYSETPOS) {
    return `${every} on ${someOfTheDays(codes, parts.BYSETPOS)}`
  }
  if (unit === 'week' && interval === 1 && isMondayToFriday(codes)) {
    return 'Every weekday'
  }
  return `${every} on ${daysInWords(codes)}`
}

const dayOfMonth = day => (day > 0 ? `day ${day}` : `the ${placeInWords(day)} day`)

const listOf = (numbers, inWords) =>
  numbers
    .split(',')
    .map(number => inWords(+number))
    .join(', ')

// "20270131T..." is "2027-01-31".
export const dayOfRule = text => `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`

export const ruleWords = rule => {
  if (!rule) {
    return 'Does not repeat'
  }
  const parts = partsOf(rule)
  const words = [everyInWords(parts, UNITS[parts.FREQ], +(parts.INTERVAL || 1))]
  if (parts.BYMONTHDAY) {
    words.push(` on ${listOf(parts.BYMONTHDAY, dayOfMonth)}`)
  }
  if (parts.BYMONTH) {
    words.push(` in ${listOf(parts.BYMONTH, month => monthName(`2027-${String(month).padStart(2, '0')}-01`))}`)
  }
  if (parts.COUNT) {
    words.push(parts.COUNT === '1' ? ', one time' : `, ${parts.COUNT} times`)
  }
  if (parts.UNTIL) {
    const day = dayOfRule(parts.UNTIL)
    words.push(`, until ${dayMonth(day)} ${day.slice(0, 4)}`)
  }
  return words.join('')
}
