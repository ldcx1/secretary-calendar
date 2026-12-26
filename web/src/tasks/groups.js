import { addDays, compareText } from '../time.js'
import { PRIORITY_NAMES } from './priorities.js'

// Such a line is a day of a repeated task that is over. The subtasks belong to the task that is open.
const isClosedDay = task => !!task.rrule && task.state !== 'open'

export const subtasksOf = (task, tasks) => (isClosedDay(task) ? [] : tasks.filter(other => other.parent_id === task.id))

const topTasks = tasks => {
  const parents = new Set(tasks.filter(task => !isClosedDay(task)).map(task => task.id))
  return tasks.filter(task => !task.parent_id || !parents.has(task.parent_id))
}

// A group is its place on the page and its name.
const PINNED = [0, 'Pinned']
const LAST = Infinity

const byDay = today => task => {
  if (!task.start) {
    return [LAST, 'Without a day']
  }
  if (task.late) {
    return [1, 'Late']
  }
  const day = task.start.slice(0, 10)
  if (day <= today) {
    return [2, 'Today']
  }
  if (day === addDays(today, 1)) {
    return [3, 'Tomorrow']
  }
  return day < addDays(today, 7) ? [4, 'Next 7 days'] : [5, 'Later']
}
const byPriority = task => [5 - task.priority, PRIORITY_NAMES[task.priority]]
const byList = lists => task => [1, lists.find(list => list.id === task.list_id)?.name]
const bySection = sections => task => {
  const index = sections.findIndex(section => section.id === task.section_id)
  return index < 0 ? [LAST, 'No section'] : [index + 1, sections[index].name || 'No section']
}

const byStart = (a, b) => compareText(a.start || '', b.start || '')
const inOrder = (a, b) => a.place - b.place || compareText(a.name, b.name)

export const groupTasks = (tasks, { group, isPlain, lists, sections, today }) => {
  const top = topTasks(tasks)
  if (isPlain) {
    return [['', top]]
  }
  const groupers = {
    day: byDay(today),
    priority: byPriority,
    list: byList(lists),
    section: bySection(sections),
  }
  const groups = {}
  for (const task of top) {
    const [place, name] = task.pinned ? PINNED : groupers[group](task)
    const found = (groups[`${place} ${name}`] ||= { place, name, tasks: [] })
    found.tasks.push(task)
  }
  if (group === 'day') {
    Object.values(groups).forEach(found => found.tasks.sort(byStart))
  }
  return Object.values(groups)
    .sort(inOrder)
    .map(({ name, tasks: ofGroup }) => [name, ofGroup])
}
