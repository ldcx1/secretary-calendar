import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { post } from '../door.js'
import { Button, Choice } from '../ui/button.jsx'
import { Field } from '../ui/field.jsx'
import { Input } from '../ui/input.jsx'
import { isRound, keepNote, noteOf, secondsToShow, useFocus, useSeconds } from './clock.js'
import { Dial } from './dial.jsx'
import { Records } from './records.jsx'
import { endRest, useRest } from './rest.js'

const HOUR = 3600 // seconds
const MOST_TASKS = 60

const tasksOf = async when => (await post('/tasks', { query: { when, kinds: ['task'] } })).tasks

const useTasks = () => {
  const { tick } = useApp()
  const [tasks, setTasks] = useState([])
  useEffect(() => {
    const load = async () => {
      const ofToday = await tasksOf('today')
      const withoutDay = await tasksOf('none')
      setTasks([...ofToday, ...withoutDay].slice(0, MOST_TASKS))
    }
    load().catch(() => {})
  }, [tick])
  return tasks
}

function RunningFocus({ focus, stop }) {
  const { now } = useApp()
  const [note, setNote] = useState(() => noteOf(focus))
  const write = e => {
    setNote(e.target.value)
    keepNote(focus, e.target.value, now)
  }
  return (
    <div className="under">
      <Field label="Note (if you want)" wide>
        <Input onChange={write} placeholder="What did you do?" value={note} />
      </Field>
      <div className="center">
        <Button icon="stop" kind="main" onClick={() => stop({ note })}>
          Stop and keep
        </Button>
      </div>
      <p className="quiet">Under one minute is not kept.</p>
    </div>
  )
}

function OwnerField({ tasks, owner, setOwner }) {
  const { start } = useApp()
  const habits = start.habits.filter(habit => !habit.archived)
  return (
    <Field label="For" wide>
      <select onChange={e => setOwner(e.target.value)} value={owner}>
        <option value="">Nothing special</option>
        <optgroup label="Habits">
          {habits.map(({ id, name }) => (
            <option key={id} value={`habit:${id}`}>
              {name}
            </option>
          ))}
        </optgroup>
        <optgroup label="Tasks">
          {tasks.map(task => (
            <option key={task.id} value={task.owner}>
              {task.title}
            </option>
          ))}
        </optgroup>
      </select>
    </Field>
  )
}

const dialOf = ({ focus, seconds, secondsOfRound, settings }) => {
  const isCountdown = isRound(focus.kind)
  return {
    filled: isCountdown ? Math.min(1, seconds / secondsOfRound) : (seconds % HOUR) / HOUR,
    seconds: secondsToShow(focus.kind, seconds, secondsOfRound),
    title: focus.title,
    text: isCountdown ? `of ${settings.work} minutes` : 'stopwatch',
  }
}

export function Focus() {
  const { focus, begin, stop, secondsOfRound, settings } = useFocus()
  const seconds = useSeconds(focus)
  const { rest, secondsLeft } = useRest(!!focus)
  const tasks = useTasks()
  const [kind, setKind] = useState('pomodoro')
  const [owner, setOwner] = useState('')

  const dial = focus
    ? dialOf({ focus, seconds, secondsOfRound, settings })
    : {
        filled: 0,
        seconds: secondsLeft || (isRound(kind) ? secondsOfRound : 0),
        title: secondsLeft ? 'Break' : 'Ready',
        text: ' ',
      }
  const start = body => {
    endRest()
    return begin(body)
  }
  const startNextRound = () => {
    const { owner, key, title, round } = rest
    return start({ kind: 'pomodoro', owner, key, title, round })
  }

  return (
    <section className="page focus-page">
      <Dial {...dial} />
      {focus ? (
        <RunningFocus focus={focus} key={focus.id} stop={stop} />
      ) : (
        <div className="under">
          <Choice
            label="Kind of clock"
            onChange={setKind}
            options={[
              ['pomodoro', `Rounds of ${settings.work} min`],
              ['stopwatch', 'Stopwatch'],
            ]}
            value={kind}
          />
          <OwnerField owner={owner} setOwner={setOwner} tasks={tasks} />
          <div className="center">
            <Button icon="play" kind="main" onClick={() => start({ kind, owner: owner || null })}>
              Start
            </Button>
            {secondsLeft > 0 && (
              <Button kind="line" onClick={startNextRound}>
                Next round: {rest.title}
              </Button>
            )}
          </div>
        </div>
      )}
      <Records owner={owner} />
    </section>
  )
}
