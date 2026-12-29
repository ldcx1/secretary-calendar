// What the grid shows in the mode "Places": a bar for each time that differs from the normal week, and the days that you
// have just swept over.
import { colorOfRun, daysText, nameOfRun, nameOfStay, runsOfDays, weekdaysText } from '../places/stay-words.js'
import { addDays, range, toDay } from '../time.js'
import { element } from './draw.js'

const FIRST_OF_THE_DAY = -1

const barEvent = (id, { first, last, title, isEditable = true, ...props }) => ({
  id,
  title,
  start: first,
  end: addDays(last, 1),
  allDay: true,
  editable: isEditable,
  extendedProps: { front: FIRST_OF_THE_DAY, ...props },
})

const barsOfStays = (stays, places, chosen) =>
  stays.map(stay =>
    barEvent(`s:${stay.id}`, {
      first: stay.first,
      last: stay.last,
      title: nameOfStay(stay, places),
      more: weekdaysText(stay),
      color: places[stay.place]?.color || 'gray',
      isChosen: chosen?.stay === stay.id,
      bar: { stay },
    }),
  )

const ownDaysOf = infoByDay =>
  Object.keys(infoByDay)
    .filter(day => infoByDay[day].own)
    .sort()
    .map(day => ({ day, parts: infoByDay[day].parts }))

const barsOfDays = (infoByDay, places, chosen) =>
  runsOfDays(ownDaysOf(infoByDay)).map(run =>
    barEvent(`o:${run.days[0]}`, {
      first: run.days[0],
      last: run.days.at(-1),
      title: nameOfRun(run, places),
      color: colorOfRun(run, places),
      isChosen: run.days.some(day => chosen?.days?.includes(day)),
      bar: { run },
    }),
  )

/** What a proposal wants, before the yes. */
export const barsOfGhosts = ghosts =>
  ghosts.map(({ id, isRemoved, ...ghost }) =>
    barEvent(id, { ...ghost, isEditable: false, bar: { isProposed: true, isRemoved } }),
  )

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
    ...barsOfStays(data.stays, places, chosen),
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
  ].join(' ')
}

export const barWords = ({ title, start, end, extendedProps: { bar, more } }) => {
  const days = daysText(toDay(start), addDays(toDay(end || start), end ? -1 : 0))
  return [bar.isProposed && 'Proposal', title, more, days].filter(Boolean).join(', ')
}

export const isSwept = (span, day) => !!span && !span.hours && span.first <= day && day <= (span.last || span.first)
