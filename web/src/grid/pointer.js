import { overlaps, overlapWords } from '../inside.js'
import { isElsewhere } from '../places/place-of-day.js'
import { addDays, dayShort, length, minutesBetween, timeText, toDay, toWall } from '../time.js'
import { wasStopped, watchEscape } from './escape.js'
import { isPlace, placeDrops, placePointer } from './place-pointer.js'
import { pressedPart } from './pressed.js'
import { makeSweep } from './sweep.js'
import { isInRows } from './views.js'

const DAY_LENGTH = 10
const WALL_LENGTH = 16
const wall = text => text.slice(0, text.length === DAY_LENGTH ? DAY_LENGTH : WALL_LENGTH)
// A thing from the panel has a length in minutes, and for the library that is no day at all.
const wholeDay = event => ({ start: wall(event.startStr), end: addDays(wall(event.startStr), 1), all_day: true })
const timeOf = event => ({ start: wall(event.startStr), end: wall(event.endStr), all_day: event.allDay })

export const makeHint = latest => (block, to, isItself) => {
  const { app, onHint } = latest()
  if (to.all_day) {
    onHint(dayShort(to.start), false)
    return
  }
  const overlapping = overlaps(app.data?.blocks, { ...block, ...to }, isItself)
  const words = [overlapWords(overlapping) || 'Free', isElsewhere(app, block, to) && 'You are at another place then']
  const time = `${timeText(to.start)} to ${timeText(to.end)} (${length(minutesBetween(to.start, to.end))})`
  onHint(`${dayShort(to.start)}, ${time}. ${words.filter(Boolean).join('. ')}`, overlapping.length > 0)
}

// A thing from the panel at the side has no id: it is known by its owner and its day.
const isSameThing = (block, other) =>
  block && !block.id && other.owner === block.owner && (other.key || null) === (block.key || null)

const clicks = latest => {
  const opensDay = view => latest().app.narrow && isInRows(view.type)
  return {
    eventClick: ({ event, jsEvent, el, view }) => {
      jsEvent.preventDefault()
      const { block, ghost } = event.extendedProps
      if (opensDay(view)) {
        latest().onDay((block?.start || '').slice(0, DAY_LENGTH), el)
        return
      }
      if (block) {
        latest().onOpen(block, el, { ...pressedPart(jsEvent), ghost })
      }
    },
    dateClick: ({ allDay, dateStr, dayEl, jsEvent, view }) => {
      if (opensDay(view)) {
        latest().onDay(dateStr.slice(0, DAY_LENGTH), dayEl)
        return
      }
      const time = wall(dateStr)
      const hasHours = !allDay && !isInRows(view.type)
      // A free part of a frame belongs to the frame. To make something new there: pull.
      const host = hasHours && latest().hosts.find(({ start, end }) => start <= time && time < end)
      if (host) {
        latest().onOpen(host.block, null, { event: jsEvent })
        return
      }
      const isHeadOfDay = jsEvent.target.closest?.('.dc, .dh')
      if (!isHeadOfDay) {
        latest().onNew({ start: time, all_day: allDay }, dayEl, jsEvent)
      }
    },
    moreLinkClick: ({ date, jsEvent }) => {
      const link = jsEvent.target.closest('button, a, [role=button]') || jsEvent.target
      latest().onDay(toDay(date), link)
      return true
    },
  }
}

const pulls = (latest, root, showHint) => ({
  select: selected => latest().onNew({ ...timeOf(selected), drawn: true }, null, selected.jsEvent),
  selectAllow: () => true,
  eventAllow: (span, event) => {
    const block = event?.extendedProps.block
    if (span.allDay && block?.kind === 'habit') {
      return false
    }
    const to = { start: toWall(span.start), end: toWall(span.end), all_day: span.allDay }
    showHint(block, to, other => other.id === event?.id || isSameThing(block, other))
    return true
  },
  eventDragStart: () => {
    root.classList.add('moving')
    watchEscape(() => latest().onHint('It stays where it was', false))
  },
  eventDragStop: () => {
    root.classList.remove('moving')
    latest().onHint(null)
  },
  eventResizeStop: () => latest().onHint(null),
  eventDrop: ({ event, revert, el, jsEvent }) => {
    const copy = jsEvent?.ctrlKey || jsEvent?.altKey
    latest().onMove(event.extendedProps, timeOf(event), { revert, el, copy })
  },
  eventResize: ({ event, revert, el }) => latest().onMove(event.extendedProps, timeOf(event), { revert, el }),
  // The library drew the thing from the panel at the side. The page draws it again when the server has it.
  eventReceive: ({ event }) => {
    const to = event.allDay ? wholeDay(event) : timeOf(event)
    const thing = event.extendedProps
    event.remove()
    latest().onHint(null)
    latest().onMove(thing, to, { revert: () => {}, el: null })
  },
})

// The same hand does other things in the mode "Places".
export const pointerOptions = (latest, root, showHint) => {
  const usual = { ...clicks(latest), ...pulls(latest, root, showHint) }
  const inMode = { ...usual, ...placePointer(latest, makeSweep(root)) }
  const drops = placeDrops(latest)
  const now = () => (latest().app.arranging ? inMode : usual)
  const handlers = Object.fromEntries(Object.keys(usual).map(name => [name, (...given) => now()[name](...given)]))
  return {
    ...handlers,
    eventAllow: (span, event) => {
      if (wasStopped()) {
        return false
      }
      return isPlace(event) ? drops.allow(span, event) : now().eventAllow(span, event)
    },
    eventDrop: info => (wasStopped() ? info.revert() : now().eventDrop(info)),
    eventReceive: info => {
      if (wasStopped()) {
        info.event.remove()
        latest().onHint(null)
      } else if (isPlace(info.event)) {
        drops.receive(info)
      } else {
        usual.eventReceive(info)
      }
    },
  }
}
