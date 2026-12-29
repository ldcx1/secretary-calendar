import { addLanes, dayOf, laneOf } from '../grid/lanes.js'
import { LANES } from '../grid/views.js'
import { addDays, addMonths, dayLong, dayMonth, monthName, monthShort, startOfWeek } from '../time.js'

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
const BEGIN_WITH_THE_DAY = ['day', 'days3', 'agenda']
const MANY_DAYS = ['weeks2', 'weeks3', 'month', 'year', 'agenda']

export const showsManyDays = view => MANY_DAYS.includes(view)

/** The days of this view stand beside each other, and you can go on by one day. */
export const goesByDays = view => view in LANES

const NOVEMBER = 11
const januaryOf = day => `${day.slice(0, 4)}-01-01`

/** In the last two months of a year, the page of now begins with this month: what you plan comes after it. */
const firstOfYear = (day, today) => {
  const thisMonth = `${today.slice(0, 7)}-01`
  const isInThisYear = day.slice(0, 4) === today.slice(0, 4)
  return isInThisYear && day >= thisMonth && +today.slice(5, 7) >= NOVEMBER ? thisMonth : januaryOf(day)
}

/** The day where the page begins that has this day. A work week begins on Monday, also when your week begins on Sunday. */
export const firstOf = (view, day, { firstDayOfWeek, today }) => {
  if (BEGIN_WITH_THE_DAY.includes(view)) {
    return day
  }
  if (view === 'month') {
    return `${day.slice(0, 7)}-01`
  }
  if (view === 'year') {
    return firstOfYear(day, today)
  }
  const first = startOfWeek(day, firstDayOfWeek)
  return view === 'work' ? dayOf(laneOf(first, view), view) : first
}

const MONTHS_IN_VIEW = { month: 1, year: 12 }
export const lastOf = (view, first) => {
  if (goesByDays(view)) {
    return addLanes(first, LANES[view].visible - 1, view)
  }
  const next = view in MONTHS_IN_VIEW ? addMonths(first, MONTHS_IN_VIEW[view]) : addDays(first, DAYS_TO_THE_NEXT[view])
  return addDays(next, -1)
}

const turnWeek = ({ view, day, first }, calendar, direction) => {
  const begin = firstOf(view, first, calendar)
  if (first === begin) {
    return addDays(day, 7 * direction)
  }
  return direction > 0 ? addDays(begin, 7) : begin
}

/** The day of the next page or of the one before. From the middle of a week it goes to the edge of the week. */
export const turnPage = (shown, calendar, direction) => {
  const { view, day, first } = shown
  if (view === 'year') {
    const isBackToJanuary = direction < 0 && first !== januaryOf(first)
    return isBackToJanuary ? januaryOf(first) : addMonths(day, 12 * direction)
  }
  if (view === 'month') {
    return addMonths(day, direction)
  }
  if (view === 'week' || view === 'work') {
    return turnWeek(shown, calendar, direction)
  }
  return addDays(goesByDays(view) ? first : day, direction * DAYS_TO_THE_NEXT[view])
}

const daysInWords = (first, last) => {
  const isOneMonth = first.slice(0, 7) === last.slice(0, 7)
  return isOneMonth ? `${+first.slice(8)}–${dayMonth(last)}` : `${dayMonth(first)} – ${dayMonth(last)}`
}

/** The words above the calendar, and the quiet word behind them. */
export const titleOf = ({ view, day, first, last }) => {
  if (view === 'day') {
    const [weekday, date, month] = dayLong(first).split(' ')
    return [`${date} ${month}`, weekday]
  }
  if (view === 'month') {
    return [monthName(day), day.slice(0, 4)]
  }
  if (view === 'year') {
    const isOneYear = first.slice(0, 4) === last.slice(0, 4)
    return isOneYear
      ? [day.slice(0, 4)]
      : [`${monthShort(first)} ${first.slice(0, 4)} – ${monthShort(last)}`, last.slice(0, 4)]
  }
  return [daysInWords(first, last), last.slice(0, 4)]
}
