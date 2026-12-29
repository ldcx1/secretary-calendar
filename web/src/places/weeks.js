// A stay has a week of its own: seven days from Monday, and null for a day that stays as it is.
import { weekday } from '../time.js'

const DAYS_OF_THE_WEEK = 7

/** Does the stay change this day? A stay from Monday to Friday leaves the weekend as it is. */
export const isOnDay = ({ first, last, week }, day) => first <= day && day <= last && !!week[weekday(day)]

/** The same parts on each day. */
export const weekOfDays = parts => Array(DAYS_OF_THE_WEEK).fill(parts)

/** Only the days of the week that these days are. */
export const weekOfTheseDays = (days, parts) => {
  const numbers = days.map(weekday)
  return weekOfDays(parts).map((same, number) => (numbers.includes(number) ? same : null))
}
