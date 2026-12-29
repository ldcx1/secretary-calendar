// What the grid shows in the mode "Places": a bar for each time that differs from the normal week, and the days that you
// have just swept over.
import { colorOfRun, daysText, nameOfRun, nameOfStay, runsOfDays, weekdaysText } from '../places/stay-words.js'
import { isOnDay } from '../places/weeks.js'
import { addDays, daysBetween, range, toDay } from '../time.js'
import { element } from './draw.js'

// They stand first on their day. The one with the open card is above them: where the room ends, the others go behind "+2".
const BEFORE_THE_REST = -1
const BEFORE_THE_OTHER_BARS = -2

const barEvent = (id, { first, last, title, isEditable = true, isChosen, ...props }) => ({
  id,
  title,
  start: first,
  end: addDays(last, 1),
  allDay: true,
  editable: isEditable,
  extendedProps: { front: isChosen ? BEFORE_THE_OTHER_BARS : BEFORE_THE_REST, isChosen, ...props },
})

/** The days that stand beside each other, as {first, last}. */
const partsOfDays = days => {
  const parts = []
  for (const day of days) {
    const part = parts.at(-1)
    if (part && addDays(part.last, 1) === day) {
      part.last = day
    } else {
      parts.push({ first: day, last: day })
    }
  }
  return parts
}

/** Are you at the place of this stay on this day? A shorter stay or a day of its own can lie on it. */
const isThere = (stay, info, day) => {
  const { own, parts = [] } = info || {}
  const ids = parts.length ? parts.map(([, id]) => id) : [null]
  return isOnDay(stay, day) && !own && ids.includes(stay.place)
}

/** The days on which the stay counts. A bar never lies on another day. One day more on both sides of the page says that
 * the bar goes on there. */
const partsOfStay = (stay, { start, end, places: infoByDay }) => {
  const [before, after] = [addDays(start, -1), addDays(end, 1)]
  const [from, to] = [stay.first > before ? stay.first : before, stay.last < end ? addDays(stay.last, 1) : after]
  const isKnown = day => start <= day && day < end
  const counts = day => (isKnown(day) ? isThere(stay, infoByDay[day], day) : isOnDay(stay, day))
  return partsOfDays(range(from, to).filter(counts))
}

const barsOfStay = (stay, data, places, chosen) => {
  const parts = partsOfStay(stay, data)
  return parts.map((part, number) =>
    barEvent(`s:${stay.id}:${part.first}`, {
      ...part,
      title: nameOfStay(stay, places),
      more: weekdaysText(stay),
      color: places[stay.place]?.color || 'gray',
      isChosen: chosen?.stay === stay.id,
      bar: { stay, ...part, beginsBefore: number > 0, goesOn: number < parts.length - 1 },
    }),
  )
}

const ownDaysOf = infoByDay =>
  Object.keys(infoByDay)
    .filter(day => infoByDay[day].own)
    .sort()
    .map(day => ({ day, parts: infoByDay[day].parts }))

const barsOfDays = (infoByDay, places, chosen) =>
  runsOfDays(ownDaysOf(infoByDay)).map(run => {
    const [first, last] = [run.days[0], run.days.at(-1)]
    return barEvent(`o:${first}`, {
      first,
      last,
      title: nameOfRun(run, places),
      color: colorOfRun(run, places),
      isChosen: run.days.some(day => chosen?.days?.includes(day)),
      bar: { run, first, last },
    })
  })

/** Where the whole stay is when a hand puts one part of its bar on these days. */
export const daysAfterPull = ({ stay, first, last }, to) => {
  const whole = stay || { first, last }
  return {
    first: addDays(whole.first, daysBetween(first, to.first)),
    last: addDays(whole.last, daysBetween(last, to.last)),
  }
}

/** What a proposal wants, before the yes. */
export const barsOfGhosts = ghosts =>
  ghosts.flatMap(({ id, isRemoved, stay, ...ghost }) => {
    const days = range(ghost.first, addDays(ghost.last, 1))
    return partsOfDays(stay ? days.filter(day => isOnDay(stay, day)) : days).map(part =>
      barEvent(`${id}:${part.first}`, { ...ghost, ...part, isEditable: false, bar: { isProposed: true, isRemoved } }),
    )
  })

const sweptHours = ({ first, last, hours }) =>
  range(first, addDays(last, 1)).map(day => ({
    id: `w:${day}`,
    start: `${day}T${hours[0]}`,
    end: `${day}T${hours[1]}`,
    display: 'background',
    extendedProps: { cls: 'swept' },
  }))

export const placeBars = ({ data, places, arranging, hasHours }) => {
  const { chosen, span } = arranging
  return [
    ...data.stays.flatMap(stay => barsOfStay(stay, data, places, chosen)),
    ...barsOfDays(data.places, places, chosen),
    ...(hasHours && span?.hours ? sweptHours(span) : []),
  ]
}

export const barContent = ({ event }) => {
  const { more } = event.extendedProps
  return element('span', 'tt', element('b', '', event.title), more && ` ${more}`)
}

export const barClass = ({ event, isDragging, isResizing, isMirror }) => {
  const { bar, color, isChosen } = event.extendedProps
  const isMoving = isDragging || isResizing || isMirror
  return [
    `ev stay all long c-${color}`,
    isChosen ? 'chosen' : '',
    isMoving ? 'drag' : '',
    bar.isProposed ? 'ghost' : '',
    bar.isRemoved ? 'old' : '',
    bar.beginsBefore ? 'begins-before' : '',
    bar.goesOn ? 'goes-on' : '',
  ].join(' ')
}

/** The two ends of a bar, for a mouse. Where the stay goes on after a gap, it has no end to pull. */
export const endClass = side => info => {
  const { bar } = info.event.extendedProps
  const isAnEnd = side === 'first' ? info.isStartResizable && !bar?.beginsBefore : info.isEndResizable && !bar?.goesOn
  return bar ? `end ${side} ${isAnEnd ? '' : 'none'}` : ''
}

export const barWords = ({ title, start, end, extendedProps: { bar, more } }) => {
  const days = daysText(toDay(start), addDays(toDay(end || start), end ? -1 : 0))
  return [bar.isProposed && 'Proposal', title, more, days].filter(Boolean).join(', ')
}

export const isSwept = (span, day) => !!span && !span.hours && span.first <= day && day <= (span.last || span.first)
