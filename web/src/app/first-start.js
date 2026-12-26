import { door, get, put } from '../door.js'
import { DAYS, timeText } from '../time.js'

const MONDAY = 0
// The browser counts from Monday (1) to Sunday (7), the calendar from Monday (0) to Sunday (6).
// In the calendar a week starts on a Monday, a Saturday or a Sunday.
const FIRST_DAYS = { 1: MONDAY, 6: 5, 7: 6 }

const firstDayOfWeek = locale => {
  try {
    const place = new Intl.Locale(locale)
    const week = place.getWeekInfo?.() || place.weekInfo
    return FIRST_DAYS[week?.firstDay] ?? MONDAY
  } catch {
    return MONDAY
  }
}

const settingsOfBrowser = () => {
  const format = new Intl.DateTimeFormat(navigator.language, { hour: 'numeric' })
  const { timeZone, hour12, locale } = format.resolvedOptions()
  return { zone: timeZone || 'UTC', clock: hour12 ? 12 : 24, first_day: firstDayOfWeek(locale) }
}

export const takeSettingsOfBrowser = async say => {
  const { zone: zoneOfBrowser, ...others } = settingsOfBrowser()
  await put('/settings', others)
  try {
    await put('/settings', { zone: zoneOfBrowser })
  } catch (error) {
    say(`Choose your time zone in the settings: ${error.message}`, { isError: true })
    return get('/start')
  }
  const start = await get('/start')
  const { zone, clock, first_day } = start.settings
  const zoneInWords = zone.replaceAll('_', ' ')
  say(
    `From your browser: ${zoneInWords}, ${clock} hours, the week starts on ${DAYS[first_day]}. ` +
      'You can change it in the settings',
    { isLong: true },
  )
  return start
}

const wallTime = (date, timeZone) => {
  try {
    return date.toLocaleString('sv', { timeZone })
  } catch {
    return null // The server knows more names of zones than some browsers.
  }
}

// On a journey the clock of this device is not the one of the calendar. It is said one time for each journey.
export const sayOtherZone = (zone, say) => {
  const zones = `${zone} ${settingsOfBrowser().zone}`
  if (door.storage.get('zones') === zones) {
    return
  }
  door.storage.set('zones', zones)
  const now = new Date()
  const there = wallTime(now, zone)
  if (there && there !== wallTime(now)) {
    const place = zone.split('/').at(-1).replaceAll('_', ' ')
    say(`All hours here are the ones of ${place}. There it is ${timeText(there.slice(11, 16))}`, { isLong: true })
  }
}
