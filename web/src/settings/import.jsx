import { useRef, useState } from 'react'
import { useApp } from '../app/context.js'
import { post } from '../door.js'
import { dayWithYear, timeText } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Field } from '../ui/field.jsx'

const COUNTS = {
  total: 'All',
  new: 'New',
  present: 'There already',
  done: 'Closed',
  repeats: 'With a repeat',
  notes: 'Notes',
  special: 'Special days',
}
const PROBLEMS_SHOWN = 30
const TASKS_SHOWN = 8

const startWords = start => dayWithYear(start.slice(0, 10)) + (start.length > 10 ? `, ${timeText(start)}` : '')

const Problems = ({ problems, more }) => {
  const count = problems.length + more
  return (
    <details open>
      <summary>{count} tasks are not clear</summary>
      <ul>
        {problems.slice(0, PROBLEMS_SHOWN).map((problem, n) => (
          <li key={n}>{problem}</li>
        ))}
        {count > PROBLEMS_SHOWN && <li>And {count - PROBLEMS_SHOWN} more</li>}
      </ul>
    </details>
  )
}

const InThisFile = ({ found, onImport }) => {
  const lists = Object.entries(found.lists).map(([name, count]) => `${name} (${count})`)
  return (
    <div className="found">
      <h3>In this file</h3>
      <dl>
        {Object.entries(COUNTS).map(([key, name]) => (
          <div key={key}>
            <dt>{name}</dt>
            <dd>{found.count[key]}</dd>
          </div>
        ))}
      </dl>
      <p className="quiet">Lists: {lists.join(', ')}</p>
      {found.problems.length > 0 && <Problems more={found.more_problems} problems={found.problems} />}
      <h3>The first tasks</h3>
      <ul className="plain">
        {found.sample.slice(0, TASKS_SHOWN).map(({ title, start }, n) => (
          <li key={n}>
            {title}
            {start && <small>{startWords(start)}</small>}
          </li>
        ))}
      </ul>
      <Button disabled={!found.count.new} kind="main" onClick={onImport}>
        Import
      </Button>
    </div>
  )
}

export function Import() {
  const { act, say } = useApp()
  const [file, setFile] = useState(null) // {text, found}
  const [done, setDone] = useState(null)
  const latest = useRef(null)
  const choose = async e => {
    const chosen = e.target.files[0]
    if (!chosen) {
      return
    }
    latest.current = chosen
    setDone(null)
    setFile(null)
    try {
      const text = await chosen.text()
      const found = await post('/import/look', { text })
      if (latest.current === chosen) {
        setFile({ text, found })
      }
    } catch (error) {
      say(error.message, { isError: true })
    }
  }
  const run = async () => {
    const answer = await act(() => post('/import/run', { text: file.text }), 'The import is done')
    if (answer) {
      setDone(answer)
      setFile(null)
    }
  }
  return (
    <>
      <div className="explain">
        <p>Bring tasks and events from another app. You see what is in the file before something changes.</p>
        <p>The file can be:</p>
        <ul>
          <li>a calendar file (.ics)</li>
          <li>
            the backup of a task app: a CSV file with the columns “List Name”, “Title”, “Start Date” and “Due Date”
          </li>
        </ul>
        <p>You can import the same file again. Known tasks do not come twice.</p>
        <p>Each app writes its columns in its own way. So look at the numbers before you press “Import”.</p>
      </div>
      <Field label="File">
        <input accept=".csv,.ics,text/csv,text/calendar" onChange={choose} type="file" />
      </Field>
      {file && <InThisFile found={file.found} onImport={run} />}
      {done && (
        <p role="status">
          New: {done.added}. Already in the calendar: {done.present}.
        </p>
      )}
    </>
  )
}
