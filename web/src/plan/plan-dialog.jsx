import { useState } from 'react'
import { useCloseThis } from '../app/close-this.js'
import { useApp } from '../app/context.js'
import { post } from '../door.js'
import { addDays, dayShort, startOfWeek, timeText } from '../time.js'
import { Button, Switch } from '../ui/button.jsx'
import { Field, Group } from '../ui/field.jsx'
import { Dialog } from '../ui/window.jsx'

const MOST_TASKS = 40

const daysToChoose = (day, today, monday) => {
  const isLater = day > today
  const isLaterWeek = monday > today
  return {
    today: { name: 'Today', from: today, to: addDays(today, 1) },
    ...(isLater
      ? { day: { name: dayShort(day), from: day, to: addDays(day, 1) } }
      : { tomorrow: { name: 'Tomorrow', from: addDays(today, 1), to: addDays(today, 2) } }),
    week: {
      name: isLaterWeek ? `Week of ${dayShort(monday)}` : 'The rest of this week',
      from: isLaterWeek ? monday : today,
      to: addDays(monday, 7),
    },
    seven: { name: 'The next 7 days', from: today, to: addDays(today, 7) },
  }
}

const firstChoice = (view, day, today) => {
  if (view !== 'day') {
    return 'week'
  }
  return day > today ? 'day' : 'today'
}

const tasksWithoutDay = async () => {
  const { tasks } = await post('/tasks', { query: { when: 'none', kinds: ['task'] } })
  return tasks.slice(0, MOST_TASKS).map(task => task.id)
}

const nothingWords = missed => {
  if (!missed.length) {
    return 'Everything has a time already.'
  }
  const [first] = missed
  return `Nothing fits. ${first.title}: ${first.why}`
}

export function PlanDialog() {
  const { canTalk, close, day, discuss, load, now, say, show, start, view } = useApp()
  const closeThis = useCloseThis()
  const today = now.slice(0, 10)
  const monday = startOfWeek(day < today ? today : day, start.settings.first_day)
  const choices = daysToChoose(day, today, monday)
  const frames = start.habits.filter(habit => !habit.archived && habit.plan.frame && habit.plan.inside.length)

  const [chosen, setChosen] = useState(firstChoice(view, day, today))
  const [what, setWhat] = useState({ habits: true, dated: true, later: false, fill: true })
  const [isBusy, setBusy] = useState(false)
  const { habits, dated, later } = what
  const fill = what.fill && frames.length > 0

  const plan = async () => {
    const { from, to } = choices[chosen]
    setBusy(true)
    try {
      const ids = later ? await tasksWithoutDay() : []
      const { missed, proposal } = await post('/plan', { from, to, habits, dated, ids, fill })
      await load()
      closeThis()
      if (proposal) {
        show(proposal)
      } else {
        say(nothingWords(missed))
      }
    } catch (error) {
      say(error.message, { isError: true })
      setBusy(false)
    }
  }
  const foot = (
    <>
      {canTalk && (
        <Button kind="line" onClick={() => discuss(`week:${monday}`)}>
          Discuss the week
        </Button>
      )}
      <span className="gap" />
      <Button disabled={isBusy || !(habits || dated || later || fill)} kind="main" onClick={plan}>
        {isBusy ? 'It looks…' : 'Show a proposal'}
      </Button>
    </>
  )
  return (
    <Dialog foot={foot} onClose={close} title="Find a time">
      <Group>
        <Field label="Which days">
          <select onChange={event => setChosen(event.target.value)} value={chosen}>
            {Object.entries(choices).map(([key, { name }]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <WhatToPlan frames={frames} onChange={more => setWhat({ ...what, ...more })} what={what} />
      </Group>
      <Rules settings={start.settings} />
    </Dialog>
  )
}

const WhatToPlan = ({ frames, onChange, what }) => (
  <>
    <Switch hint="Also one that overlaps with something" on={what.habits} onChange={habits => onChange({ habits })}>
      Habits without a time
    </Switch>
    <Switch on={what.dated} onChange={dated => onChange({ dated })}>
      Tasks with a day, but no time
    </Switch>
    {frames.length > 0 && (
      <Switch
        hint="Tasks without a day from its lists go into its free parts"
        on={what.fill}
        onChange={fill => onChange({ fill })}
      >
        Fill {frames.map(habit => `“${habit.name}”`).join(' and ')}
      </Switch>
    )}
    <Switch on={what.later} onChange={later => onChange({ later })}>
      {frames.length ? 'All tasks without a day' : 'Tasks without a day'}, {MOST_TASKS} at most
    </Switch>
  </>
)

const Rules = ({ settings }) => (
  <details className="explain">
    <summary>How it decides</summary>
    <h3>What stays</h3>
    <p>Events and tasks with a time stay where they are.</p>
    <p>A habit with a time stays too. It moves only when a task or an event overlaps with it.</p>

    <h3>Which time it uses</h3>
    <p>
      It uses only your hours, {timeText(settings.day_start)} to {timeText(settings.day_end)}, and only from now on.
    </p>

    <h3>What comes first</h3>
    <ol>
      <li>Habits</li>
      <li>Tasks with an earlier day</li>
      <li>Tasks with a higher priority</li>
    </ol>
    <p>
      Each one gets the first free time that is long enough. It must be in the part of the day and at the place that you
      chose.
    </p>
    <p>A habit of some times a week gets days with a break between them, if it can.</p>

    <h3>A habit with other things in it</h3>
    <p>The tasks of its lists go into its free parts first. Nothing else goes there.</p>

    <h3>Subtasks</h3>
    <p>Subtasks with a length get the times, in their order. The task above them gets none.</p>

    <h3>What does not fit</h3>
    <p>The proposal has a list of it, with the reasons.</p>
  </details>
)
