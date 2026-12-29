import { useMemo, useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { post } from '../door.js'
import { Button, Choice } from '../ui/button.jsx'
import { Bin } from './bin.jsx'
import { Board } from './board.jsx'
import { groupTasks, subtasksOf } from './groups.js'
import { Head } from './head.jsx'
import { Navigation } from './navigation.jsx'
import { findFilter, isFilter, isSearch, listOf } from './queries.js'
import { FinishedDays, TaskRow } from './task-row.jsx'

const PAUSE_OF_TYPING = 150 // milliseconds

const useFoundTasks = query => {
  const isWithoutWord = isSearch(query) && !query.text
  const ask = () => (isWithoutWord ? { tasks: [] } : post('/tasks', { query }))
  return useAnswer(ask, JSON.stringify(query), query.text ? PAUSE_OF_TYPING : 0)?.tasks
}

const possibleGroup = (chosen, list, sections) => {
  const isImpossible = (chosen === 'section' && !sections.length) || (chosen === 'list' && list)
  return isImpossible ? 'day' : chosen
}

export function Tasks() {
  const { isChoosing, narrow, now, picked, query, start } = useApp()
  const [chosenGroup, setGroup] = useState('day')
  const [isBoard, setBoard] = useState(false)
  const found = useFoundTasks(query)

  const list = listOf(query, start.lists)
  const sections = list ? start.sections.filter(section => section.list_id === list.id) : []
  const group = possibleGroup(chosenGroup, list, sections)
  const isPlain = !!query.state || isSearch(query)

  // Not `query`: the groups change when the answer is here.
  const groups = useMemo(
    () => groupTasks(found || [], { group, isPlain, lists: start.lists, sections, today: now.slice(0, 10) }),
    [found, group, start.lists, sections.length],
  )
  const turnBoard = () => {
    setBoard(!isBoard)
    setGroup('section')
  }
  const showsGroups = !isPlain && !query.bin && !(isBoard && list)
  const isUnsaved = isFilter(query) && !findFilter(query, start.filters)
  return (
    <div className="page tasks">
      {!narrow && <Navigation />}
      <section className={`tasks-main ${isChoosing || picked.size > 0 ? 'choosing' : ''}`}>
        <Head isBoard={isBoard} list={list} onBoard={turnBoard} />
        {showsGroups && <GroupLine group={group} list={list} onGroup={setGroup} sections={sections} />}
        {isUnsaved && <UnsavedFilter />}
        <Content board={isBoard && list && { list, sections }} found={found} groups={groups} />
      </section>
    </div>
  )
}

function Content({ board, found, groups }) {
  const { query } = useApp()
  if (query.bin) {
    return <Bin />
  }
  if (board) {
    const tasks = (found || []).filter(task => !task.parent_id)
    return <Board list={board.list} sections={board.sections} tasks={tasks} />
  }
  return (
    <div className="scroll">
      {found && !found.length && <NothingFound query={query} />}
      {groups.map(([name, tasks]) => (
        <section key={name}>
          {name && (
            <h3>
              {name}
              <small>{tasks.length}</small>
            </h3>
          )}
          <ul>{tasks.flatMap(task => rowsOf(task, found))}</ul>
        </section>
      ))}
    </div>
  )
}

const rowsOf = (task, tasks, deep = 0) => {
  const row = task.days ? (
    <FinishedDays deep={deep} key={`${task.id} ${task.week} ${task.state}`} task={task} />
  ) : (
    <TaskRow deep={deep} isBelowItsTask={deep > 0} key={`${task.id} ${task.key || ''}`} task={task} />
  )
  return [row, ...subtasksOf(task, tasks).flatMap(subtask => rowsOf(subtask, tasks, deep + 1))]
}

const nothingWords = query => {
  if (!isSearch(query)) {
    const isDefaultList = query.lists?.length === 1 && query.lists[0] === 'inbox'
    return isDefaultList ? 'Tasks without a list wait here.' : 'Nothing here.'
  }
  return query.text ? 'Nothing found.' : 'Write a word.'
}
const NothingFound = ({ query }) => <p className="quiet empty">{nothingWords(query)}</p>

const groupChoices = (list, sections) => {
  const choices = [
    ['day', 'Day'],
    ['priority', 'Priority'],
  ]
  if (!list) {
    return [...choices, ['list', 'List']]
  }
  return sections.length ? [...choices, ['section', 'Section']] : choices
}

function GroupLine({ group, list, onGroup, sections }) {
  const { isChoosing, setChoosing, setPicked } = useApp()
  // An empty choice ends the choosing, see app/state.js.
  const turnChoosing = () => (isChoosing ? setPicked(new Map()) : setChoosing(true))
  return (
    <div className="sorted">
      <span className="quiet">Group by</span>
      <Choice label="Group by" onChange={onGroup} options={groupChoices(list, sections)} small value={group} />
      <span className="gap" />
      <Button aria-pressed={isChoosing} kind={`choose ${isChoosing ? 'soft' : 'line'}`} onClick={turnChoosing}>
        Choose
      </Button>
    </div>
  )
}

function UnsavedFilter() {
  const { query, setOpen } = useApp()
  return (
    <p className="quiet">
      This filter is not saved.{' '}
      <button className="link" onClick={() => setOpen({ is: 'edit', table: 'filter', query })} type="button">
        Save it
      </button>
    </p>
  )
}
