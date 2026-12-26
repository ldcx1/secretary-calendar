import { addDays, dayLong, dayMonth, monthName, startOfWeek, toDay } from '../time.js'

export const TABS = [
  ['calendar', 'Calendar', 'calendar'],
  ['tasks', 'Tasks', 'list'],
  ['habits', 'Habits', 'habit'],
  ['focus', 'Focus', 'focus'],
  ['numbers', 'Numbers', 'chart'],
]
export const VIEW_NAMES = {
  day: 'Day',
  days3: '3 days',
  work: 'Work week',
  week: 'Week',
  weeks2: '2 weeks',
  weeks3: '3 weeks',
  month: 'Month',
  year: 'Year',
  agenda: 'Agenda',
}
const DAYS_TO_THE_NEXT = { day: 1, days3: 3, week: 7, work: 7, weeks2: 14, weeks3: 21, agenda: 14 }
const DAYS_OF_A_WORK_WEEK = 5
const BEGIN_WITH_THE_DAY = ['days3', 'agenda']
const MANY_DAYS = ['weeks2', 'weeks3', 'month', 'year', 'agenda']

export const showsManyDays = view => MANY_DAYS.includes(view)

const addMonths = (day, count) => {
  const [year, month, date] = day.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month + count, 0))
  const newDate = Math.min(date, lastDay.getUTCDate())
  return toDay(lastDay).slice(0, 8) + String(newDate).padStart(2, '0')
}

export const turnPage = (view, day, direction) => {
  if (view === 'year') {
    return addMonths(day, 12 * direction)
  }
  if (view === 'month') {
    return addMonths(day, direction)
  }
  return addDays(day, direction * DAYS_TO_THE_NEXT[view])
}

const daysInWords = (first, last) => {
  const isOneMonth = first.slice(0, 7) === last.slice(0, 7)
  return isOneMonth ? `${+first.slice(8)}–${dayMonth(last)}` : `${dayMonth(first)} – ${dayMonth(last)}`
}

export const titleOf = (view, day, firstDayOfWeek) => {
  const year = day.slice(0, 4)
  if (view === 'day') {
    const [weekday, date, month] = dayLong(day).split(' ')
    return [`${date} ${month}`, weekday]
  }
  if (view === 'month') {
    return [monthName(day), year]
  }
  if (view === 'year') {
    return [year]
  }
  const first = BEGIN_WITH_THE_DAY.includes(view) ? day : startOfWeek(day, firstDayOfWeek)
  const days = view === 'work' ? DAYS_OF_A_WORK_WEEK : DAYS_TO_THE_NEXT[view]
  const last = addDays(first, days - 1)
  return [daysInWords(first, last), last.slice(0, 4)]
}
