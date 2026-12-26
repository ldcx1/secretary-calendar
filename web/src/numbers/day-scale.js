import { minuteInside, minutesFrom } from './words.js'

const HOUR = 60
const LONG_DAY = 900 // minutes: a line for each second hour is then too much

export const isPlanned = block =>
  block.start && !block.all_day && !block.frame && !['skipped', 'wont'].includes(block.state)

// The line goes from the first to the last thing of the day, in whole hours. All places on it are in percent.
export const scaleOf = (day, planned, now) => {
  const things = [...planned, ...day.focused]
  const minute = wall => minuteInside(day.day, wall)
  const first = Math.min(day.from, minutesFrom(day.day, now), ...things.map(thing => minute(thing.start)))
  const last = Math.max(day.to, minutesFrom(day.day, now), ...things.map(thing => minute(thing.end)))
  const low = Math.floor(first / HOUR) * HOUR
  const high = Math.ceil(last / HOUR) * HOUR
  const share = minutes => (minutes / (high - low)) * 100
  return {
    low,
    high,
    minute,
    left: at => `${share(at - low)}%`,
    width: (start, end) => `${share(end - start)}%`,
  }
}

export const hoursOn = ({ low, high }) => {
  const step = high - low > LONG_DAY ? 3 * HOUR : 2 * HOUR
  const hours = []
  for (let at = Math.ceil(low / step) * step; at < high; at += step) {
    hours.push(at)
  }
  return hours.filter(at => at > low)
}

export const staysOf = (day, places, { low, high, minute }) => {
  const minuteAt = time => minute(`${day.day}T${time}`)
  return day.places
    .map(([time, id], n) => {
      const next = day.places[n + 1]
      return { start: Math.max(low, minuteAt(time)), end: next ? minuteAt(next[0]) : high, place: places[id] }
    })
    .filter(({ start, end, place }) => place && end > start)
}

export const inLanes = blocks => {
  const ends = []
  const placed = blocks.map(block => {
    const free = ends.findIndex(end => end <= block.start)
    const lane = free < 0 ? ends.length : free
    ends[lane] = block.end
    return { block, lane }
  })
  return { placed, lanes: ends.length }
}

// What is done and has no measured time gets a mark at the hour when it was done.
export const marksOf = (day, planned, { minute }) => {
  const measured = new Set(day.focused.map(focus => focus.owner))
  const blocks = planned.filter(block => block.state === 'done' && !measured.has(block.owner))
  const others = day.more.filter(thing => thing.at.length > 10)
  return [
    ...blocks.map(({ color, title, end }) => ({ color, title, minute: minute(end) })),
    ...others.map(({ color, title, at }) => ({ color, title, minute: minute(at) })),
  ]
}
