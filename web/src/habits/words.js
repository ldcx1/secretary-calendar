import { DAYS, timeText } from '../time.js'

export const PARTS = [
  ['any', 'Any time'],
  ['morning', 'Morning'],
  ['afternoon', 'Afternoon'],
  ['evening', 'Evening'],
]
const IN_PART = {
  any: 'at a free time',
  morning: 'in the morning',
  afternoon: 'in the afternoon',
  evening: 'in the evening',
}
export const WORKDAYS = [0, 1, 2, 3, 4]

export const goalWords = ({ goal }) => {
  if (goal.kind === 'times') {
    return `${goal.n} ${goal.n === 1 ? 'time' : 'times'} a week`
  }
  if (goal.kind === 'hours') {
    return `${goal.n} ${goal.n === 1 ? 'hour' : 'hours'} a week`
  }
  if (goal.days.length === 7) {
    return 'Every day'
  }
  if (goal.days.join() === WORKDAYS.join()) {
    return 'Monday to Friday'
  }
  return goal.days.map(day => DAYS[day].slice(0, 3)).join(', ')
}

export const whenWords = plan => (plan.time ? `at ${timeText(plan.time)}` : IN_PART[plan.part])
