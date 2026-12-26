// Of an entry that exists only the changed fields go to the server: one day of a repeat keeps what it has of its own,
// and the rest follows the entry.
import { specialOf } from '../special/when.jsx'
import { addDays, addMinutes, usualLength } from '../time.js'

const isSame = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
export const isEmpty = record => !Object.keys(record).length
const inKeyOrder = record => Object.entries(record || {}).sort()

const changedFields = (before, after) =>
  Object.fromEntries(Object.entries(after).filter(([key, value]) => !isSame(value, before[key])))

export const timeFields = (values, settings) => {
  if (!values.day) {
    return { start: null }
  }
  if (values.time) {
    const start = `${values.day}T${values.time}`
    const minutes = values.minutes || usualLength(settings, values.list_id)
    return { start, end: addMinutes(start, minutes), all_day: false }
  }
  const lastDay = values.lastDay && values.lastDay >= values.day ? values.lastDay : values.day
  return { start: values.day, end: addDays(lastDay, 1), all_day: true }
}

export const entryFields = (title, values) => ({
  title,
  kind: values.kind,
  list_id: values.list_id,
  section_id: values.section_id,
  priority: values.priority,
  tags: values.tags,
  rrule: values.day ? values.rrule : null,
  remind: values.remind,
  note: values.note,
  checklist: values.checklist.filter(step => step.text.trim()),
  place_id: values.place_id,
  minutes: values.minutes || null,
})

// All steps are one field of the entry. What another device did to them while the form was open stays: here `before` are
// the steps that the form loaded.
export const mergeSteps = ({ before, wanted, stored }) => {
  const stepIn = (steps, { id }) => steps.find(step => step.id === id)
  const steps = wanted.flatMap(step => {
    const own = changedFields(stepIn(before, step) || {}, step)
    const other = stepIn(stored, step)
    const isRemovedByOther = !other && isEmpty(own)
    return isRemovedByOther ? [] : [{ ...step, ...other, ...own }]
  })
  const addedByOther = stored.filter(step => !stepIn(before, step) && !stepIn(wanted, step))
  return [...steps, ...addedByOther]
}

const TIME_KEYS = ['day', 'time', 'minutes', 'noTime', 'lastDay']

export const entryChanges = (before, title, values, settings) => {
  const changes = changedFields(before, entryFields(title, values))
  if (values.day && values.time) {
    delete changes.minutes // the end of the entry says it
  }
  if (TIME_KEYS.some(key => !isSame(values[key], before[key]))) {
    Object.assign(changes, timeFields(values, settings))
  }
  return changes
}

// A special day keeps its type and its day in one field. A countdown also has a start, with or without an hour.
export const specialFields = (title, values, day) => {
  const fields = {
    title,
    kind: 'special',
    list_id: values.list_id,
    note: values.note,
    remind: values.remind,
    pinned: values.pinned,
    special: specialOf(values.special, day),
  }
  if (values.special.type === 'countdown') {
    fields.start = values.time ? `${day}T${values.time}` : day
  }
  return fields
}

export const specialChanges = (row, { special, ...others }) => {
  const changes = changedFields({ ...row, pinned: !!row.pinned }, others)
  const isOtherSpecial = !isSame(inKeyOrder(special), inKeyOrder(row.special))
  if (isOtherSpecial) {
    changes.special = special
  }
  if (others.start && (isOtherSpecial || changes.start)) {
    Object.assign(changes, { start: others.start, special })
  }
  return changes
}
