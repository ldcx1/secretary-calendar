import { useState } from 'react'
import { useApp } from '../app/context.js'
import { patch } from '../door.js'
import { Button } from '../ui/button.jsx'
import { TaskRow } from './task-row.jsx'

const NO_SECTION = { id: null, name: 'No section' }
const isIn = (section, task) => (task.section_id || null) === section.id

export function Board({ list, sections, tasks }) {
  const needsNoSection = !sections.length || tasks.some(task => !task.section_id)
  const columns = needsNoSection ? [NO_SECTION, ...sections] : sections
  const [over, setOver] = useState(null)
  return (
    <div className="board">
      {columns.map(section => (
        <Column
          isOver={over === section.name}
          key={section.id || 'none'}
          list={list}
          onOver={isOver => setOver(isOver ? section.name : null)}
          section={section}
          tasks={tasks}
        />
      ))}
    </div>
  )
}

function Column({ isOver, list, onOver, section, tasks }) {
  const { act, newTask } = useApp()
  const { id, name } = section
  const tasksHere = tasks.filter(task => isIn(section, task))

  const drop = event => {
    event.preventDefault()
    onOver(false)
    const task = tasks.find(other => other.id === event.dataTransfer.getData('text/plain'))
    if (task && !isIn(section, task)) {
      act(() => patch(`/item/${task.id}`, { set: { section_id: id } }), `${task.title}: ${name}`)
    }
  }
  const allowDrop = event => {
    event.preventDefault()
    onOver(true)
  }
  const addTask = event => newTask({ list_id: list.id, section_id: id, later: true }, event.currentTarget)
  return (
    <section
      aria-label={name}
      className={isOver ? 'over' : ''}
      onDragLeave={() => onOver(false)}
      onDragOver={allowDrop}
      onDrop={drop}
    >
      <h3>
        {name}
        <small>{tasksHere.length}</small>
        <span className="gap" />
        <Button icon="plus" label={`New task in ${name}`} onClick={addTask} />
      </h3>
      <ul>
        {tasksHere.map(task => (
          <div draggable key={task.id} onDragStart={event => event.dataTransfer.setData('text/plain', task.id)}>
            <TaskRow task={task} />
          </div>
        ))}
      </ul>
    </section>
  )
}
