// In a view with hours each day is a lane, and all lanes stand beside each other on a long strip. A lane has a number,
// so its place on the strip is one multiplication. The strip of a work week has no Saturday and no Sunday.
import { addDays, daysBetween } from '../time.js'

const A_MONDAY = '2001-01-01'
const LANES_OF_A_WORK_WEEK = 5

export const laneOf = (day, view) => {
  const days = daysBetween(A_MONDAY, day)
  if (view !== 'work') {
    return days
  }
  const weeks = Math.floor(days / 7)
  return weeks * LANES_OF_A_WORK_WEEK + Math.min(days - weeks * 7, LANES_OF_A_WORK_WEEK)
}

export const dayOf = (lane, view) => {
  if (view !== 'work') {
    return addDays(A_MONDAY, lane)
  }
  const weeks = Math.floor(lane / LANES_OF_A_WORK_WEEK)
  return addDays(A_MONDAY, weeks * 7 + lane - weeks * LANES_OF_A_WORK_WEEK)
}

export const addLanes = (day, count, view) => dayOf(laneOf(day, view) + count, view)
