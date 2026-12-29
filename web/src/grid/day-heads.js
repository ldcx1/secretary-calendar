import { cardsOfDay, dayWords } from '../boards/lines.js'
import { initialsOf, placeClass, placesOf, placeText } from '../places/place-of-day.js'
import { dayLong, dayShort, minuteOf, toDay } from '../time.js'
import { button, element, icon } from './draw.js'
import { pickDays } from './pick-days.js'
import { isInRows } from './views.js'

const numberOf = day => Number(day.slice(8))
const withoutWeekday = text => text.replace(/^\w+,? /, '')

const dateSign = (info, text) => element('span', `dn ${info.isToday ? 'today' : ''}`, text)

const placeSign = places => {
  if (!places.length) {
    return null
  }
  const names = places.map(({ color, name }, index) =>
    element('b', `c-${color}`, index > 0 && element('i', '', '→ '), name),
  )
  return element('span', `pn c-${places[0].color}`, ...names)
}

// The line of the place is there before its name comes, so the hours below do not hop.
const emptyPlaceSign = () => element('span', 'pn', '\u00a0')

const agentsSign = words => {
  const sign = element('span', 'as', icon('agent'))
  sign.title = words
  return sign
}

const titleWith = placeWords =>
  `${placeWords || 'No place'}. Click to change. Pull over more days to change them together.`

const laneHead = (info, { data, places }) => {
  const day = toDay(info.date)
  const placesHere = data?.places?.[day]
  const words = placeText(placesHere, places)
  const today = info.isToday ? ', today' : ''
  const weekday = info.weekdayText || dayShort(day).slice(0, 3)
  const isLoading = !placesHere && Object.keys(places).length > 0
  return button(
    'dh',
    {
      'data-day': day,
      'aria-label': `${dayLong(day)}${today}. Place: ${words || 'none'}. Change the place`,
      title: titleWith(words),
    },
    element('span', 'dt', dateSign(info, String(numberOf(day))), element('span', 'wn', weekday)),
    isLoading ? emptyPlaceSign() : placeSign(placesOf(placesHere, places)),
  )
}

const cellHead = (info, { app, data, places, agentBoards }) => {
  const day = toDay(info.date)
  const placesHere = data?.places?.[day]
  const words = placeText(placesHere, places)
  const agents = dayWords(cardsOfDay(agentBoards, day))
  const showsMonth = numberOf(day) === 1 && !app.narrow
  const letters = placesOf(placesHere, places).map(place => initialsOf(place.name))
  return button(
    'dc',
    {
      'data-day': day,
      tabindex: -1,
      'aria-label': `${dayLong(day)}. Place: ${words || 'none'}. Change the place${agents ? `. ${agents}` : ''}`,
      title: titleWith(words),
    },
    dateSign(info, showsMonth ? withoutWeekday(dayShort(day)) : String(numberOf(day))),
    agents && agentsSign(agents),
    placeSign(placesOf(placesHere, places)),
    letters.length > 0 && element('span', 'pi', letters.join('·')),
  )
}

const placeClassOf = (info, { app, data, places }) =>
  app.start.settings.show.places ? placeClass(data?.places?.[toDay(info.date)], places) : ''

// The hour gives way when the time of now stands on it. Midnight stands below its line, because above it the grid ends.
const HEIGHT_OF_NOW = 23 // minutes
const MIDDLE_OF_MIDNIGHT = 10 // minutes
const hourClass = (info, now) => {
  const minute = (info.time?.milliseconds ?? 0) / 60000
  const isNear = Math.abs((minute || MIDDLE_OF_MIDNIGHT) - minuteOf(now)) < HEIGHT_OF_NOW
  return `sh ${minute ? '' : 'midnight'} ${isNear ? 'near' : ''}`
}

// The calendar library keeps these functions as long as it lives, so `latest` gives the data of now.
export const dayHeads = (latest, root) => {
  const pickable = head => pickDays(head, root, (days, from) => latest().onDays(days, from))
  const headOf = info =>
    isInRows(info.view.type) ? element('span', 'dh plain', info.weekdayText) : pickable(laneHead(info, latest()))
  return {
    dayCellClass: info => `cl ${placeClassOf(info, latest())}`,
    dayHeaderClass: info => `hd ${isInRows(info.view.type) ? '' : placeClassOf(info, latest())}`,
    dayHeaderContent: info => ({ domNodes: [headOf(info)] }),
    dayCellTopContent: info => ({ domNodes: [pickable(cellHead(info, latest()))] }),
    slotHeaderClass: info => hourClass(info, latest().now),
  }
}
