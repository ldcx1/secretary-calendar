import { clockOf, minuteOf, MINUTES_OF_A_DAY, minutesBetween } from '../time.js'

const MOST = 5
const QUARTER = 15
const HOUR = 60
const LATER = 150

const roundUp = (minute, step) => Math.ceil(minute / step) * step

const nextQuarter = now => roundUp(minuteOf(now) + 1, QUARTER)
export const nextQuarterToday = now => clockOf(Math.min(MINUTES_OF_A_DAY - 1, nextQuarter(now)))

const takesTime = block => block.start && !block.all_day && block.state === 'open' && block.kind !== 'layer'

const startsBetween = (from, end, busy, { minutes, gap }) => {
  const starts = []
  let freeFrom = from
  for (const taken of [...busy, { start: end, end }]) {
    const freeTo = Math.min(taken.start, end)
    for (let start = freeFrom; freeTo - start >= minutes; start = roundUp(start + LATER, HOUR)) {
      starts.push(start)
    }
    freeFrom = Math.max(freeFrom, roundUp(taken.end + gap, QUARTER))
  }
  return starts
}

// A frame that takes tasks of this list comes first, and there "your hours" do not count.
export const freeHours = ({ blocks, day, minutes, settings, now, list, ignoredOwners }) => {
  if (!blocks) {
    return []
  }
  const earliest = now.slice(0, 10) === day ? nextQuarter(now) : 0
  const minuteOfDay = wall => Math.max(0, minutesBetween(`${day}T00:00`, wall))
  const timeOf = block => ({ start: minuteOfDay(block.start), end: minuteOfDay(block.end) })
  const inOrder = taken => taken.map(timeOf).sort((a, b) => a.start - b.start)

  const there = blocks.filter(block => takesTime(block) && !ignoredOwners.includes(block.owner))
  const frames = there.filter(block => block.frame && block.inside.includes(list))
  const busy = inOrder(there)
  const busyInFrames = inOrder(there.filter(block => !block.frame))
  const wanted = { minutes, gap: settings.gap || 0 }

  const inFrames = frames
    .map(timeOf)
    .flatMap(frame =>
      startsBetween(Math.max(earliest, frame.start), Math.min(MINUTES_OF_A_DAY, frame.end), busyInFrames, wanted),
    )
  const dayStart = Math.max(earliest, minuteOf(settings.day_start))
  const dayEnd = minuteOf(settings.day_end) || MINUTES_OF_A_DAY
  const inYourHours = startsBetween(dayStart, dayEnd, busy, wanted)

  return [...new Set([...inFrames, ...inYourHours])]
    .slice(0, MOST)
    .sort((a, b) => a - b)
    .map(clockOf)
}
