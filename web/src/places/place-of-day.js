// `parts` are the hours of a day from which a place counts: [["00:00", its id], ["17:00", its id]]. `away` is the word for
// a day without a place on purpose: the name of this time, or "Away".
import { timeText } from '../time.js'

const NO_COLOR = 'none'

export const placesOf = (info, places) => {
  if (info?.away) {
    return [{ time: '00:00', name: info.away, color: 'gray' }]
  }
  const parts = (info?.parts || []).filter(([, id]) => id)
  return parts.map(([time, id]) => ({ time, ...places[id] })).filter(place => place.name)
}

// "Home": H, "Work 1": W1
export const initialsOf = name => {
  const words = name.split(' ').filter(Boolean)
  const firstLetters = words.map(word => [...word][0].toUpperCase())
  return words.length > 1 ? firstLetters[0] + firstLetters.at(-1) : firstLetters[0]
}

// Home, the office, and home again: the office says what this day is. So the two ends have no name and no colour.
export const tellingPlaces = ({ parts }) => {
  const isBetween = parts.length > 2 && parts[0][1] === parts.at(-1)[1]
  return isBetween ? parts.slice(1, -1) : parts
}

/** The places for the head of a day. `placeText` has all of them. */
export const headPlacesOf = (info, places) => placesOf(info && { ...info, parts: tellingPlaces(info) }, places)

/** A small cell has room for two of them. */
export const cellPlacesOf = (info, places) => {
  const all = headPlacesOf(info, places)
  return all.length > 2 ? all.slice(1, -1) : all
}

export const placeText = (info, places) =>
  placesOf(info, places)
    .map(({ name, time }, index) => (index === 0 && time === '00:00' ? name : `from ${timeText(time)} ${name}`))
    .join(', ')

/** The colours of the day, in their order. A small cell has room for three. */
export const placeClass = (info, places) => {
  if (info?.away) {
    return 'pl c-gray'
  }
  const parts = info ? tellingPlaces(info) : []
  const [first = NO_COLOR, second, third] = parts.map(([, id]) => places[id]?.color || NO_COLOR)
  if ([first, second, third].every(color => !color || color === NO_COLOR)) {
    return ''
  }
  const names = [third ? 'trio' : second && 'two', `c-${first}`, second && `d-${second}`, third && `e-${third}`]
  return ['pl', ...names.filter(Boolean)].join(' ')
}

const placesFor = (block, habits) => {
  const habit = habits.find(({ id }) => block?.owner === `habit:${id}`)
  return block?.place_id ? [block.place_id] : habit?.plan.places || []
}

// Must the block be at a place where you are not at this time? core/places.py has the same rule: `at_place`.
export const isElsewhere = ({ data, start: { habits } }, block, { start, end }) => {
  const wanted = placesFor(block, habits)
  const parts = data?.places[start.slice(0, 10)]?.parts || []
  const endOfDay = '24:00'
  const until = end.slice(0, 10) === start.slice(0, 10) ? end.slice(11) : endOfDay
  const during = parts.filter(([from], n) => from < until && (parts[n + 1]?.[0] || endOfDay) > start.slice(11))
  return wanted.length > 0 && !(during.length && during.every(([, place]) => wanted.includes(place)))
}
