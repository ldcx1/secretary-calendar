import { useMemo, useState } from 'react'
import { agentName } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { cardWords } from '../boards/states.js'
import { post } from '../door.js'
import { length } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { rowsOf } from './task-rows.js'

const MOST_ROWS = 80

function Heading({ heading }) {
  const { setOpen, where } = useApp()
  return (
    <li className="of-task">
      <button
        className={`c-${heading.color}`}
        onClick={e => setOpen({ is: 'item', at: where(e.currentTarget), id: heading.id })}
        type="button"
      >
        <span className="read">Subtasks of </span>
        {heading.title}
        <Icon name="right" size={12} />
      </button>
    </li>
  )
}

const wordsOf = ({ minutes, steps: [done, steps], work }) =>
  [
    minutes && length(minutes),
    steps > 0 && `${done} of ${steps} steps`,
    work && `${agentName(work.agent)}: ${cardWords(work)}`,
  ]
    .filter(Boolean)
    .join(', ')

function TaskRow({ task, depth, count, isOpened, onUnfold }) {
  const { openBlock, tickOff } = useApp()
  const block = { ...task, start: null, end: null, all_day: false, repeat: false }
  const words = wordsOf(task)
  return (
    <li className={depth ? 'deep' : ''} style={depth ? { '--deep': depth } : undefined}>
      <div className={`thing task c-${task.color}`} data-pull={JSON.stringify({ ...block, note: undefined })}>
        <button aria-label={`Done: ${task.title}`} className="ring task" onClick={() => tickOff(task)} type="button" />
        <button className="open" onClick={e => openBlock(block, e.currentTarget)} type="button">
          <span className="tt">{task.title}</span>
          {words && <small>{words}</small>}
        </button>
        {count > 0 && (
          <button
            aria-expanded={isOpened}
            aria-label={`${count} ${count === 1 ? 'subtask' : 'subtasks'} of ${task.title}`}
            className="unfold"
            onClick={onUnfold}
            type="button"
          >
            {count}
            <Icon name="down" size={14} />
          </button>
        )}
      </div>
    </li>
  )
}

const toggle = (ids, id) => {
  const next = new Set(ids)
  if (!next.delete(id)) {
    next.add(id)
  }
  return next
}

export function TasksWithoutDay() {
  const { start, newTask } = useApp()
  const answer = useAnswer(() => post('/tasks', { query: { when: 'none', kinds: ['task'] } }))
  const tasks = answer?.tasks || []
  const [chosenList, setList] = useState('all')
  const [opened, setOpened] = useState(new Set())

  const lists = start.lists.filter(({ id }) => tasks.some(task => task.list_id === id))
  const list = lists.some(({ id }) => id === chosenList) ? chosenList : 'all' // Its last task can be done.
  const rows = useMemo(() => {
    const shown = tasks.filter(task => list === 'all' || task.list_id === list)
    return rowsOf(shown, opened)
  }, [tasks, list, opened])
  return (
    <section>
      <h3>
        Tasks without a day{' '}
        <Button icon="plus" label="New task without a day" onClick={e => newTask({ later: true }, e.currentTarget)} />
      </h3>
      {lists.length > 1 && (
        <select aria-label="List" onChange={e => setList(e.target.value)} value={list}>
          <option value="all">All lists</option>
          {lists.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      )}
      {answer && !rows.length && <p className="quiet">Nothing waits here.</p>}
      <ul>
        {rows
          .slice(0, MOST_ROWS)
          .map(({ heading, task, depth, count }) =>
            heading ? (
              <Heading heading={heading} key={`of ${heading.id}`} />
            ) : (
              <TaskRow
                count={count}
                depth={depth}
                isOpened={opened.has(task.id)}
                key={task.id}
                onUnfold={() => setOpened(ids => toggle(ids, task.id))}
                task={task}
              />
            ),
          )}
      </ul>
    </section>
  )
}
