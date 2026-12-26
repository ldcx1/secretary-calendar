const HOUR_AND_MINUTES = /^(\d{1,2})(?:[:.h]?([0-5]\d))?(am|pm)?$/
const ONE_DIGIT_AND_MINUTES = /^(\d)([0-5]\d)(am|pm)?$/

const hourOfDay = (hour, half) => {
  if (!half) {
    return hour < 24 ? hour : null
  }
  if (hour < 1 || hour > 12) {
    return null
  }
  return (hour % 12) + (half === 'pm' ? 12 : 0)
}

// "9", "930", "9:30", "9.30", "21", "9pm" become "09:30".
export const readTime = text => {
  const typed = String(text).trim().toLowerCase().replace(/\s/g, '')
  const found = typed.match(HOUR_AND_MINUTES) || typed.match(ONE_DIGIT_AND_MINUTES)
  if (!found) {
    return null
  }
  const [, digits, minutes = '00', half] = found
  const hour = hourOfDay(+digits, half)
  return hour === null ? null : `${String(hour).padStart(2, '0')}:${minutes}`
}

const MINUTES = /^(\d{1,4})m?$/
const HOURS = /^(\d{1,2}(?:\.\d+)?)h(?:ours?|rs?)?(\d{1,2})?m?$/
const CLOCK = /^(\d{1,2}):([0-5]\d)$/

// "45", "45m", "1h", "1h30", "1:30", "1.5h" become minutes.
export const readLength = text => {
  const typed = String(text)
    .trim()
    .toLowerCase()
    .replace(/\s|min(ute)?s?/g, '')
    .replace(',', '.')
  const minutes = typed.match(MINUTES)
  if (minutes) {
    return +minutes[1] || null
  }
  const hours = typed.match(HOURS)
  if (hours) {
    return Math.round(+hours[1] * 60) + +(hours[2] || 0) || null
  }
  const clock = typed.match(CLOCK)
  return clock ? +clock[1] * 60 + +clock[2] : null
}
