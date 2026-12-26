import { addDays, dayMonth, length, MINUTES_OF_A_DAY, minutesBetween, timeText } from '../time.js'

export const MEASURES = [
  ['focus', 'Focus'],
  ['tasks', 'Tasks'],
  ['habits', 'Habits'],
]

export const timeWords = minutes => (minutes ? length(Math.round(minutes)) : '0 min')

export const amountWords = (measure, amount) => {
  if (measure === 'focus') {
    return timeWords(amount)
  }
  return `${amount} ${amount === 1 ? measure.slice(0, -1) : measure}`
}

export const weekWords = monday => `${dayMonth(monday)} to ${dayMonth(addDays(monday, 6))}`
export const hourWords = hour => timeText(`${String(hour % 24).padStart(2, '0')}:00`)

export const minutesFrom = (day, wall) => minutesBetween(`${day}T00:00`, wall)
export const minuteInside = (day, wall) => Math.max(0, Math.min(MINUTES_OF_A_DAY, minutesFrom(day, wall)))
