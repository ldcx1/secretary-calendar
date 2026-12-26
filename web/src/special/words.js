import { dayLong, dayMonth, daysBetween, dayShort, timeText } from '../time.js'

export const TYPES = {
  birthday: { name: 'Birthday', titleHint: 'Whose birthday?' },
  anniversary: { name: 'Anniversary', titleHint: 'What began on this day?' },
  payday: { name: 'Payday', titleHint: 'Payday' },
  countdown: { name: 'Countdown', titleHint: 'What do you wait for?' },
}
export const typeName = type => TYPES[type].name
export const titleHint = type => TYPES[type].titleHint
export const detailsHint = type => (type === 'birthday' ? 'Ideas for a gift…' : 'Details…')

const NEAR_DAYS = { 1: 'tomorrow', 0: 'today', '-1': 'yesterday' }
const WITHOUT_YEAR = 300 // days: the name of the month is clear without its year

export const daysLeftParts = days => {
  if (days > 1) {
    return [days, 'days']
  }
  return days < -1 ? [-days, 'days ago'] : ['', NEAR_DAYS[days]]
}
export const daysLeftText = days => daysLeftParts(days).join(' ').trim()

export const countOf = (block, today) => {
  const days = daysBetween(today, block.start.slice(0, 10))
  return days >= 0 || block.special.after ? daysLeftText(days) : null
}

export const ageOf = ({ type, years }) => {
  if (!years) {
    return null
  }
  if (type === 'birthday') {
    return `turns ${years}`
  }
  return `${years} ${years === 1 ? 'year' : 'years'}`
}

const isSameYear = (a, b) => a.slice(0, 4) === b.slice(0, 4)

export const longDay = (day, today) => (isSameYear(day, today) ? dayLong(day) : `${dayLong(day)} ${day.slice(0, 4)}`)

const shortDay = (day, today) => {
  const isYearClear = isSameYear(day, today) || daysBetween(today, day) < WITHOUT_YEAR
  return isYearClear ? dayShort(day) : `${dayMonth(day)} ${day.slice(0, 4)}`
}

// "Fri 14 Mar, 18:00, turns 58"
export const dayAndAge = ({ start, special }, today) =>
  [shortDay(start, today), special.at && timeText(special.at), ageOf(special)].filter(Boolean).join(', ')

export const withCapital = text => text[0].toUpperCase() + text.slice(1)
