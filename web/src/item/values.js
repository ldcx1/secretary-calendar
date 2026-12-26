import { addDays, minutesBetween } from '../time.js'

export const valuesOfNew = (draft, today) => {
  const hasTime = draft.start && !draft.all_day
  const isWholeDays = !!draft.drawn && draft.all_day
  return {
    day: draft.start?.slice(0, 10) || draft.day || (draft.later ? null : today),
    time: hasTime ? draft.start.slice(11) : null,
    minutes: hasTime && draft.end ? minutesBetween(draft.start, draft.end) : draft.minutes || null,
    noTime: isWholeDays,
    lastDay: isWholeDays ? addDays(draft.end, -1) : null,
    kind: draft.kind || 'task',
    list_id: draft.list_id || 'inbox',
    priority: 0,
    tags: draft.tags || [],
    rrule: null,
    remind: null,
    note: '',
    checklist: [],
    place_id: null,
    section_id: draft.section_id || null,
    special: null,
    pinned: false,
  }
}

// One day of a repeated entry can stand at another time than the entry: then its block knows it.
export const valuesOfStored = (row, block) => {
  const start = block?.start ?? row.start
  const end = block?.end ?? row.end
  const isAllDay = block ? block.all_day : !!row.all_day
  const hasTime = start && !isAllDay
  return {
    day: start?.slice(0, 10) || null,
    time: hasTime ? start.slice(11, 16) : null,
    minutes: hasTime ? minutesBetween(start, end) : row.minutes,
    noTime: isAllDay,
    lastDay: isAllDay && end ? addDays(end, -1) : null,
    kind: row.kind,
    list_id: row.list_id,
    priority: row.priority,
    tags: row.tags || [],
    rrule: row.rrule,
    remind: row.remind,
    note: row.note,
    checklist: row.checklist || [],
    place_id: row.place_id,
    section_id: row.section_id,
    special: row.special,
    pinned: !!row.pinned,
  }
}

const SAID_BY_WORDS = ['day', 'time', 'minutes', 'rrule', 'list_id', 'priority']
export const valuesOfWords = read => {
  if (!read) {
    return {}
  }
  const said = Object.fromEntries(SAID_BY_WORDS.filter(key => read[key]).map(key => [key, read[key]]))
  if (read.tags?.length) {
    said.tags = read.tags
  }
  if (read.kind !== 'task') {
    said.kind = read.kind
  }
  return said
}
