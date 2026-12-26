import { useState } from 'react'
import { TaskAbove } from '../agenda/row.jsx'
import { agentName } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { cardWords } from '../boards/states.js'
import { addDays, dayMonth, dayShort, length, timeText } from '../time.js'
import { Icon } from '../ui/icon.jsx'
import { PRIORITY_NAMES } from './priorities.js'

export function TaskRow({ task, deep = 0, isBelowItsTask }) {
  const { isChoosing, openBlock, picked, setPicked } = useApp()
  const { id, key, title } = task
  const rowId = `i:${id}:${key || ''}`
  const isPicked = picked.has(rowId)

  const pick = () =>
    setPicked(current => {
      const next = new Map(current)
      if (!next.delete(rowId)) {
        next.set(rowId, { id, key, title })
      }
      return next
    })
  const pickOrOpen = event => {
    const picks = event.ctrlKey || event.metaKey || event.shiftKey || isChoosing || picked.size > 0
    if (picks && !task.special) {
      pick()
    } else {
      openBlock(task, event.currentTarget)
    }
  }
  return (
    <li
      className={`entry k-${task.kind} c-${task.color} s-${task.state} ${isPicked ? 'chosen' : ''}`}
      style={{ '--deep': deep }}
    >
      <Sign task={task} />
      <button className="open" onClick={pickOrOpen} type="button">
        {task.parent && !isBelowItsTask && <TaskAbove id={task.parent_id}>{task.parent}</TaskAbove>}
        <span className="tt">{title}</span>
        <FactsBelowTitle task={task} />
      </button>
      {!task.special && (
        <input aria-label={`Choose ${title}`} checked={isPicked} className="pick" onChange={pick} type="checkbox" />
      )}
    </li>
  )
}

function Sign({ task }) {
  const { tickOff } = useApp()
  if (task.kind === 'note') {
    return <Icon name="note" size={18} />
  }
  if (task.special) {
    return <i className="em">{task.special.icon}</i>
  }
  const isOpen = task.state === 'open'
  return (
    <button
      aria-label={`${isOpen ? 'Done' : 'Open again'}: ${task.title}`}
      className={`ring big task ${isOpen ? '' : 'on'}`}
      onClick={() => tickOff(task)}
      type="button"
    >
      {!isOpen && <Icon name={task.state === 'done' ? 'check' : 'close'} size={14} />}
    </button>
  )
}

const dayWord = (day, today) => {
  if (day === today) {
    return 'Today'
  }
  return day === addDays(today, 1) ? 'Tomorrow' : dayShort(day)
}

function ListName({ id }) {
  const list = useApp().start.lists.find(l => l.id === id)
  if (!list) {
    return null
  }
  return (
    <span className="of">
      <i className={`dot c-${list.color}`} />
      {list.name}
    </span>
  )
}

function StartTime({ task: { all_day, late, start } }) {
  const today = useApp().now.slice(0, 10)
  return (
    <span className={late ? 'late' : ''}>
      {dayWord(start.slice(0, 10), today)}
      {!all_day && ` ${timeText(start)}`}
    </span>
  )
}

function FactsBelowTitle({ task }) {
  const [doneSteps, allSteps] = task.steps
  return (
    <small>
      <ListName id={task.list_id} />
      {task.start && <StartTime task={task} />}
      {task.rrule && <Icon name="repeat" size={12} />}
      {task.priority > 0 && (
        <span className="prio">
          <Icon name="flag" size={12} />
          {PRIORITY_NAMES[task.priority]}
        </span>
      )}
      {task.minutes ? <span>{length(task.minutes)}</span> : null}
      {allSteps > 0 && (
        <span>
          {doneSteps} of {allSteps} steps
        </span>
      )}
      {task.tags.map(tag => (
        <span key={tag}>#{tag}</span>
      ))}
      {task.work && (
        <span className="of">
          <Icon name="agent" size={13} />
          {agentName(task.work.agent)}: {cardWords(task.work)}
        </span>
      )}
    </small>
  )
}

const weekWords = (monday, today) => {
  if (today < addDays(monday, 7)) {
    return 'this week'
  }
  return today < addDays(monday, 14) ? 'last week' : `in the week of ${dayMonth(monday)}`
}

export function FinishedDays({ task, deep = 0 }) {
  const today = useApp().now.slice(0, 10)
  const [isOpen, setOpen] = useState(false)
  const rowOf = day => ({ ...task, ...day, days: undefined, rrule: null })
  return (
    <>
      <li
        className={`entry k-${task.kind} c-${task.color} s-${task.state} many-days ${isOpen ? 'is-open' : ''}`}
        style={{ '--deep': deep }}
      >
        <Icon name="repeat" size={18} />
        <button aria-expanded={isOpen} className="open" onClick={() => setOpen(!isOpen)} type="button">
          <span className="tt">{task.title}</span>
          <small>
            <ListName id={task.list_id} />
            <span>
              {task.days.length} times {weekWords(task.week, today)}
            </span>
          </small>
        </button>
        <Icon name="right" size={16} />
      </li>
      {isOpen && task.days.map(day => <TaskRow deep={deep + 1} key={day.key} task={rowOf(day)} />)}
    </>
  )
}
