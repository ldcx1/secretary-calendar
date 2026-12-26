export const VIEWS = {
  day: 'timeGridDay',
  days3: 'days3',
  week: 'timeGridWeek',
  work: 'work',
  month: 'dayGridMonth',
  weeks2: 'weeks2',
  weeks3: 'weeks3',
}
export const isGrid = name => name in VIEWS

// A month shows its days as cells in rows, without hours. The other views have a lane of hours for each day.
const IN_ROWS = [VIEWS.month, VIEWS.weeks2, VIEWS.weeks3]
export const isInRows = type => IN_ROWS.includes(type)

// Below this width a block has no room for a word. What is too much then stands behind "+2".
const NARROWEST_BLOCK = 44
const WIDTH_OF_THE_HOURS = 60
const DAYS = { [VIEWS.day]: 1, [VIEWS.days3]: 3, [VIEWS.week]: 7, [VIEWS.work]: 5 }
export const mostBeside = (type, width) => {
  const lane = (width - WIDTH_OF_THE_HOURS) / (DAYS[type] ?? 1)
  return Math.max(2, Math.floor(lane / NARROWEST_BLOCK))
}

// Things of a whole day above the hours: on a low page the hours need the room.
const LOW_PAGE = 700
const VERY_LOW_PAGE = 420
export const mostOfWholeDay = height => {
  if (height < VERY_LOW_PAGE) {
    return 1
  }
  return height < LOW_PAGE ? 3 : 4
}

export const OWN_VIEWS = {
  days3: { type: 'timeGrid', duration: { days: 3 } },
  work: { type: 'timeGridWeek', hiddenDays: [0, 6] },
  weeks2: { type: 'dayGrid', duration: { weeks: 2 } },
  weeks3: { type: 'dayGrid', duration: { weeks: 3 } },
}
