// Days and times on the wall, as text: "2026-12-28" and "2026-12-28T15:00". The server gives the time now, in the
// zone of the calendar. Date objects stay in UTC here, so the zone of this device never changes something.

const MINUTE = 60_000 // milliseconds
export const MINUTES_OF_A_DAY = 24 * 60
const DAY = MINUTES_OF_A_DAY * MINUTE

const toDate = text => new Date(text.length === 10 ? `${text}T00:00:00Z` : `${text.slice(0, 16)}:00Z`)
export const toDay = date => date.toISOString().slice(0, 10)
export const toWall = date => date.toISOString().slice(0, 16)
export const addDays = (day, count) => toDay(new Date(toDate(day).getTime() + count * DAY))
export const addMinutes = (wall, count) => toWall(new Date(toDate(wall).getTime() + count * MINUTE))
// The 31st goes to the last day of a shorter month.
export const addMonths = (day, count) => {
  const [year, month, date] = day.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month + count, 0))
  const newDate = Math.min(date, lastDay.getUTCDate())
  return toDay(lastDay).slice(0, 8) + String(newDate).padStart(2, '0')
}
export const minutesBetween = (start, end) => Math.round((toDate(end) - toDate(start)) / MINUTE)
export const daysBetween = (start, end) => Math.round((toDate(end) - toDate(start)) / DAY)

// "15:30" and "2026-12-28T15:30" are both 930 minutes of their day.
export const minuteOf = time => {
  const [hour, minute] = time.slice(-5).split(':').map(Number)
  return hour * 60 + minute
}
const twoDigits = number => String(number).padStart(2, '0')
export const clockOf = minute => `${twoDigits(Math.floor(minute / 60))}:${twoDigits(minute % 60)}`

export const compareText = (a, b) => {
  if (a === b) {
    return 0
  }
  return a < b ? -1 : 1
}

// The calendar counts the days of the week from 0.
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const weekday = day => (toDate(day).getUTCDay() + 6) % 7
export const isWeekend = day => weekday(day) > 4
export const startOfWeek = (day, firstDayOfWeek = 0) => addDays(day, -((weekday(day) - firstDayOfWeek + 7) % 7))

export const range = (start, end) => {
  const days = []
  for (let day = start; day < end; day = addDays(day, 1)) {
    days.push(day)
  }
  return days
}

const format = options => {
  const formatter = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })
  // Safari writes a comma after the day of the week.
  return text => formatter.format(toDate(text)).replace(',', '')
}
export const dayLong = format({ weekday: 'long', day: 'numeric', month: 'long' })
export const dayShort = format({ weekday: 'short', day: 'numeric', month: 'short' })
export const dayMonth = format({ day: 'numeric', month: 'short' })
export const dayMonthLong = format({ day: 'numeric', month: 'long' })
export const monthName = format({ month: 'long' })
export const monthShort = format({ month: 'short' })

export const usualLength = (settings, list) => settings.lengths?.[list] || settings.length

export const length = minutes => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (minutes < 60) {
    return `${minutes} min`
  }
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

// The page sets these two at each drawing (app/state.js).
let hasTwelveHours = false
let today = ''
export const setClock = hours => {
  hasTwelveHours = hours === 12
}
export const setToday = day => {
  today = day
}
export const is12 = () => hasTwelveHours

/** " 2027", and nothing for the year of today. */
export const otherYear = day => (today && day.slice(0, 4) !== today.slice(0, 4) ? ` ${day.slice(0, 4)}` : '')

const FAR = 300 // days

// "Thu 24 Dec", and "Wed 24 Dec 2036" when it is not near: without the year it would look near.
export const dayWithYear = day => {
  const isFar = today && Math.abs(daysBetween(today, day)) > FAR
  return isFar ? `${dayShort(day)} ${day.slice(0, 4)}` : dayShort(day)
}

// "15:30" or "3:30 pm". This is only for the person: inside, the calendar always uses "15:30".
export const timeText = text => {
  const time = text.length > 5 ? text.slice(11, 16) : text
  if (!hasTwelveHours) {
    return time
  }
  const hour = +time.slice(0, 2)
  const minutes = time.slice(2)
  const half = hour % 24 < 12 ? 'am' : 'pm'
  return `${hour % 12 || 12}${minutes === ':00' ? '' : minutes} ${half}`
}

// "15:30–16:00", "3:30–4 pm", "11:30 am–1 pm".
export const fromToText = (start, end) => {
  const from = timeText(start)
  const to = timeText(end)
  const isSameHalf = hasTwelveHours && from.slice(-2) === to.slice(-2)
  return `${isSameHalf ? from.slice(0, -3) : from}–${to}`
}

// "Fri 02:00" or "14 Jan 02:00"
export const dayAndTimeText = text => {
  const day = text.slice(0, 10)
  const isNear = today && day >= today && day < addDays(today, 7)
  const dayInWords = isNear ? dayShort(day).split(' ')[0] : dayMonth(day)
  const hasTime = text.length > 10
  return hasTime ? `${dayInWords} ${timeText(text)}` : dayInWords
}
