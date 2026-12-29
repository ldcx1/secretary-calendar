// The names of the views here, and in the calendar library.
export const VIEWS = {
  day: 'day',
  days3: 'days3',
  week: 'week',
  work: 'work',
  month: 'dayGridMonth',
  weeks2: 'weeks2',
  weeks3: 'weeks3',
}
export const isGrid = name => name in VIEWS

// A month shows its days as cells in rows, without hours. The other views have a lane of hours for each day.
const IN_ROWS = [VIEWS.month, VIEWS.weeks2, VIEWS.weeks3]
export const isInRows = type => IN_ROWS.includes(type)

// The lanes that you see, and those on each side of them that are drawn too. A pull goes to each drawn lane.
export const LANES = {
  day: { visible: 1, beside: 3 },
  days3: { visible: 3, beside: 3 },
  work: { visible: 5, beside: 5 },
  week: { visible: 7, beside: 7 },
}
const drawn = ({ visible, beside }) => visible + 2 * beside

// The days that you can scroll to come from the server two weeks ahead, so not each move needs a new answer.
export const daysAhead = type => (isInRows(type) ? 0 : 14)

// Below this width a block has no room for a word. What is too much then stands behind "+2".
const NARROWEST_BLOCK = 44
export const mostBeside = widthOfLane => Math.max(2, Math.floor(widthOfLane / NARROWEST_BLOCK))

// Things of a whole day above the hours: on a low page the hours need the room.
const LOW_PAGE = 700
const VERY_LOW_PAGE = 420
export const mostOfWholeDay = (height, { arranging }) => {
  if (height < VERY_LOW_PAGE && !arranging) {
    return 1
  }
  return height < LOW_PAGE ? 3 : 4
}

// The page scrolls the hours and the days itself (strip.js), so the library draws all hours in their full height.
const lanes = view => ({ type: 'timeGrid', dayCount: drawn(LANES[view]), height: 'auto' })
export const OWN_VIEWS = {
  day: lanes('day'),
  days3: lanes('days3'),
  week: lanes('week'),
  work: { ...lanes('work'), hiddenDays: [0, 6] },
  weeks2: { type: 'dayGrid', duration: { weeks: 2 } },
  weeks3: { type: 'dayGrid', duration: { weeks: 3 } },
}
