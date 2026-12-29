// What a click, a pull and a drop do in the mode "Places". A place from the panel at the side does the same without it.
import { hoursFrom } from '../places/arranging.js'
import { daysText, hoursText, nameOfPlace } from '../places/stay-words.js'
import { addDays, toDay, toWall } from '../time.js'
import { wasStopped, watchEscape } from './escape.js'
import { daysAfterPull } from './place-bars.js'
import { spanOf } from './sweep.js'
import { isInRows } from './views.js'

const DAY_LENGTH = 10

const daysOf = event => ({
  first: event.startStr.slice(0, DAY_LENGTH),
  last: event.end ? addDays(toDay(event.end), -1) : event.startStr.slice(0, DAY_LENGTH),
})

const spanOfDrop = (event, minutes) => {
  const wall = toWall(event.start)
  const first = wall.slice(0, DAY_LENGTH)
  return { first, last: first, hours: event.allDay ? null : hoursFrom(wall, minutes) }
}

const wordsOf = ({ first, last, hours }) => `${daysText(first, last)}${hours ? `, ${hoursText(hours)}` : ''}`

export const isPlace = event => event?.extendedProps.place !== undefined

/** For a place that comes from the panel. */
export const placeDrops = latest => ({
  allow: (span, event) => {
    latest().onHint(`${event.title}: ${wordsOf(spanOfDrop({ ...span, start: span.start, allDay: span.allDay }))}`)
    return true
  },
  receive: ({ event }) => {
    const { place } = event.extendedProps
    const span = spanOfDrop(event)
    event.remove()
    latest().onHint(null)
    latest().app.dropPlace(place, span)
  },
})

export const placePointer = (latest, sweep) => {
  const colorOf = brush => latest().places[brush?.place]?.color || 'gray'
  const stopSweep = () => {
    sweep.hide()
    latest().onHint(null)
    latest().api.current.unselect()
  }
  /** Over hours, the rectangle says the days and the hours. */
  const showSweep = span => {
    const { brush } = latest().app.arranging
    sweep.show(span, colorOf(brush))
    if (!span.hours) {
      const name = brush && `${nameOfPlace(latest().places, brush.place)}: `
      latest().onHint(`${name || ''}${daysText(span.first, span.last)}`)
    }
  }
  const moveBar = ({ event, revert }) => {
    const { bar } = event.extendedProps
    const { first, last } = daysAfterPull(bar, daysOf(event))
    latest()
      .app.arranging.moveBar(bar, first, last)
      .then(answer => answer || revert())
  }
  return {
    eventClick: ({ event, jsEvent }) => {
      jsEvent.preventDefault()
      const { bar } = event.extendedProps
      if (bar && !bar.isProposed) {
        latest().app.arranging.show({ chosen: bar.stay ? { stay: bar.stay.id } : { days: bar.run.days } })
      }
    },
    dateClick: ({ allDay, dateStr, view }) => {
      const day = dateStr.slice(0, DAY_LENGTH)
      const time = allDay || isInRows(view.type) ? null : dateStr.slice(DAY_LENGTH + 1, DAY_LENGTH + 6)
      latest().app.arranging.tap(day, { time })
    },
    moreLinkClick: ({ date }) => {
      latest().app.arranging.tap(toDay(date))
      return true
    },
    select: selected => {
      latest().onHint(null)
      selected.view.calendar.unselect()
      if (!wasStopped()) {
        latest().app.arranging.sweep(spanOf(selected))
      }
    },
    selectAllow: selected => {
      watchEscape(stopSweep)
      if (wasStopped()) {
        return false
      }
      showSweep(spanOf(selected))
      return true
    },
    eventAllow: ({ start, end, allDay }, event) => {
      const { bar } = event.extendedProps
      if (allDay && bar) {
        const { first, last } = daysAfterPull(bar, { first: toDay(start), last: addDays(toDay(end), -1) })
        latest().onHint(`${event.title}: ${daysText(first, last)}`)
      }
      return allDay
    },
    eventDrop: moveBar,
    eventResize: moveBar,
  }
}
