export const rowsOf = (tasks, opened) => {
  const ids = new Set(tasks.map(task => task.id))
  const subtasksOf = id => tasks.filter(task => task.parent_id === id)

  const rowsFrom = (task, depth) => {
    const subtasks = subtasksOf(task.id)
    const row = { task, depth, count: subtasks.length }
    return opened.has(task.id) ? [row, ...subtasks.flatMap(subtask => rowsFrom(subtask, depth + 1))] : [row]
  }

  const rows = []
  const headings = new Set()
  for (const task of tasks) {
    const { parent_id: parent, parent: title, color } = task
    if (!parent || !title) {
      rows.push(...rowsFrom(task, 0))
    } else if (!ids.has(parent) && !headings.has(parent)) {
      headings.add(parent)
      rows.push({ heading: { id: parent, title, color } })
      rows.push(...subtasksOf(parent).flatMap(subtask => rowsFrom(subtask, 1)))
    }
  }
  return rows
}
