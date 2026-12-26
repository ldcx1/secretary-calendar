// What stands inside something else: the things in a frame, and a subtask in the time of its task. core/days.py
// has the same rule: `apart`.
import { addDays, compareText, minutesBetween } from './time.js'

const hasHours = block => block.start && !block.all_day
export const isAtSameTime = (a, b) => a.start < b.end && b.start < a.end

const holds = (task, subtask) => {
  const isItsSubtask = !!subtask.parent_id && task.owner === `item:${subtask.parent_id}`
  const haveHours = hasHours(task) && hasHours(subtask)
  return isItsSubtask && haveHours && task.start <= subtask.start && subtask.end <= task.end
}
const mayShareTheTime = (a, b) => !!a.frame !== !!b.frame || holds(a, b) || holds(b, a)

export const overlaps = (blocks, block, isItself = other => other.id === block.id) => {
  const counts = other => hasHours(other) && other.kind !== 'layer' && other.state === 'open' && !isItself(other)
  return (blocks || []).filter(other => counts(other) && isAtSameTime(other, block) && !mayShareTheTime(other, block))
}

export const overlapWords = overlapping => {
  if (!overlapping.length) {
    return ''
  }
  const titles = overlapping.slice(0, 2).map(block => block.title)
  return `Overlaps with ${titles.join(' and ')}`
}

const byStart = (a, b) => compareText(a.start, b.start)

const partsByDay = block => {
  const parts = []
  let start = block.start
  while (start < block.end) {
    const midnight = `${addDays(start.slice(0, 10), 1)}T00:00`
    const end = block.end < midnight ? block.end : midnight
    parts.push({ start, end })
    start = midnight
  }
  return parts
}

const MINUTES_OF_A_LINE = 25 // a line of text needs this much free space in the grid

const firstFreeTime = ({ start, end }, things) => {
  if (!things.length) {
    return [start, end]
  }
  let freeFrom = start
  for (const next of [...things, { start: end, end }]) {
    if (minutesBetween(freeFrom, next.start) >= MINUTES_OF_A_LINE) {
      return [freeFrom, next.start]
    }
    if (next.end > freeFrom) {
      freeFrom = next.end
    }
  }
  return null
}

const sideOf = (host, frames, idsThatLeave) => {
  const together = frames.filter(frame => isAtSameTime(frame, host))
  const staysBeside = frame => frame !== host && !idsThatLeave.has(frame.id) && !idsThatLeave.has(host.id)
  if (!host.frame || !together.some(staysBeside)) {
    return ''
  }
  const inOrder = together.sort((a, b) => byStart(a, b) || compareText(a.id, b.id))
  return inOrder.indexOf(host) % 2 ? 'right' : 'left'
}

const isTaskAroundItsSubtasks = (task, blocks) => {
  const atSameTime = blocks.filter(other => other !== task && isAtSameTime(other, task))
  const hasOnlySubtasks = atSameTime.every(other => !other.frame && holds(task, other))
  return !task.frame && atSameTime.length > 0 && hasOnlySubtasks
}

// A block that others lie on is a host, with one part for each day. Things lie only one level deep.
export const nest = (blocks, idsThatLeave = new Set()) => {
  const timed = blocks.filter(hasHours)
  const frames = timed.filter(block => block.frame)
  const behind = new Set([...frames, ...timed.filter(block => isTaskAroundItsSubtasks(block, timed))])
  const inFront = timed.filter(block => !behind.has(block)).sort(byStart)

  const hosts = [...behind].flatMap(block => {
    const side = sideOf(block, frames, idsThatLeave)
    return partsByDay(block).map(part => {
      const things = inFront.filter(thing => isAtSameTime(thing, part))
      return { block, ...part, things, free: firstFreeTime(part, things), side }
    })
  })

  const idsOf = things => new Set(things.map(thing => thing.id))
  return {
    hosts,
    idsInside: idsOf(hosts.flatMap(host => host.things)),
    idsInsideTheirTask: idsOf(hosts.flatMap(host => host.things.filter(thing => holds(host.block, thing)))),
    idsOnFullHosts: idsOf(hosts.filter(host => !host.free).flatMap(host => host.things)),
  }
}
