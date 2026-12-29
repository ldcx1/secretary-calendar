// A stay has a week of its own: seven days from Monday, and null for a day that stays as it is.
import { put } from '../door.js'
import { DAYS, weekday } from '../time.js'
import { alwaysText } from './stay-words.js'

/** Does the stay change this day? A stay from Monday to Friday leaves the weekend as it is. */
export const isOnDay = ({ first, last, week }, day) => first <= day && day <= last && !!week[weekday(day)]

/** The same parts on each day. */
export const weekOfDays = parts => DAYS.map(() => parts)

/** Only the days of the week that these days are. */
export const weekOfTheseDays = (days, parts) => {
  const numbers = days.map(weekday)
  return weekOfDays(parts).map((same, number) => (numbers.includes(number) ? same : null))
}

/** The normal week has these places from the first day on, on the days of the week that these days are. The answer is for
 * `act`: what to send, and the words for it. */
export const alwaysOnDays = ({ days, parts, name, since = days[0] }) => [
  () => put('/week', { days: weekOfTheseDays(days, parts), since, clear: days }),
  answer => alwaysText({ name, weekdays: [...new Set(days.map(weekday))].sort(), first: since }, answer.instead_of),
]
