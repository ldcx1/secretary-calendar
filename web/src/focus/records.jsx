import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { get, newId, post } from '../door.js'
import { TimeField } from '../picker/time-field.jsx'
import { addDays, addMinutes, dayShort, length, minutesBetween, timeText } from '../time.js'
import { Button } from '../ui/button.jsx'
import { DayField, Field } from '../ui/field.jsx'

const DAYS = 7
const MOST_RECORDS = 40
const USUAL_MINUTES = 30

const dayOf = record => record.start.slice(0, 10)

const useRecords = () => {
  const { now, tick } = useApp()
  const [records, setRecords] = useState([])
  const today = now.slice(0, 10)
  useEffect(() => {
    get('/range', { from: addDays(today, 1 - DAYS), to: addDays(today, 1) })
      .then(({ focus }) => setRecords(focus.filter(record => record.state !== 'running').reverse()))
      .catch(() => {})
  }, [tick])
  return records
}

function AddByHand({ owner, onClose }) {
  const { act, now, say } = useApp()
  const today = now.slice(0, 10)
  const [day, setDay] = useState(today)
  const [time, setTime] = useState(null)
  const [minutes, setMinutes] = useState(USUAL_MINUTES)
  const [idOfNew] = useState(newId)

  const save = async e => {
    e.preventDefault()
    if (!time) {
      say('The time is missing.', { isError: true })
      return
    }
    const start = `${day}T${time}`
    const end = addMinutes(start, minutes)
    const focus = { new_id: idOfNew, start, end, owner: owner || null, title: 'Focus' }
    const done = await act(() => post('/focus/add', focus), 'Added')
    if (done) {
      onClose()
    }
  }
  return (
    <form className="when" onSubmit={save}>
      <Field label="Day">
        <DayField max={today} onChange={next => setDay(next || today)} value={day} />
      </Field>
      <TimeField label="From" onChange={setTime} value={time} />
      <TimeField kind="length" label="Length" onChange={next => next && setMinutes(next)} value={minutes} />
      <div className="quick">
        <Button kind="main" type="submit">
          Add
        </Button>
      </div>
    </form>
  )
}

function Record({ record, isFirstOfDay, minutesOfDay }) {
  const { act, now } = useApp()
  const day = dayOf(record)
  const remove = () => act(() => post(`/focus/${record.id}/remove`), 'Removed')
  return (
    <li className="entry">
      {isFirstOfDay && (
        <b className="daybreak">
          {day === now.slice(0, 10) ? 'Today' : dayShort(day)}
          <small>{length(minutesOfDay)}</small>
        </b>
      )}
      <i className={`dot c-${record.color}`} />
      <span className="tt gap">
        {record.title}
        {record.note && <small>{record.note}</small>}
      </span>
      <span className="at">
        {timeText(record.start)} to {timeText(record.end)}
      </span>
      <Button icon="trash" label={`Remove the focus of ${timeText(record.start)}`} onClick={remove} />
    </li>
  )
}

export function Records({ owner }) {
  const { now } = useApp()
  const records = useRecords()
  const [isAdding, setAdding] = useState(false)
  const minutesOf = day =>
    records
      .filter(record => dayOf(record) === day)
      .reduce((sum, record) => sum + minutesBetween(record.start, record.end), 0)
  return (
    <div className="records">
      <h3>
        The last 7 days <small>today {length(minutesOf(now.slice(0, 10)))}</small>
        <span className="gap" />
        <Button icon="plus" kind="line" onClick={() => setAdding(!isAdding)}>
          Add by hand
        </Button>
      </h3>
      {isAdding && <AddByHand onClose={() => setAdding(false)} owner={owner} />}
      {!records.length && <p className="quiet">No focus yet.</p>}
      <ul>
        {records.slice(0, MOST_RECORDS).map((record, n) => (
          <Record
            isFirstOfDay={n === 0 || dayOf(records[n - 1]) !== dayOf(record)}
            key={record.id}
            minutesOfDay={minutesOf(dayOf(record))}
            record={record}
          />
        ))}
      </ul>
    </div>
  )
}
