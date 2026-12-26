import { useApp } from '../app/context.js'
import { door } from '../door.js'
import { Button } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { useStored } from '../ui/stored.js'

function Step({ icon, text, isDone = false, onClick }) {
  return (
    <li>
      <button className={isDone ? 'done' : ''} onClick={onClick} type="button">
        <Icon name={isDone ? 'check' : icon} size={16} />
        <span>{text}</span>
      </button>
    </li>
  )
}

export function FirstSteps() {
  const { start, setOpen, newTask } = useApp()
  const [isClosed, setClosed] = useStored(door.storage, 'started', false)
  const hasPlace = start.places.length > 0
  const hasHabit = start.habits.length > 0
  const hasTask = start.lists.some(list => list.open > 0)
  if (isClosed || (hasPlace && hasHabit && hasTask)) {
    return null
  }
  return (
    <section aria-label="First steps" className="first">
      <h3>
        First steps <Button icon="close" label="Hide the first steps" onClick={() => setClosed(true)} />
      </h3>
      <ol>
        <Step
          icon="place"
          isDone={hasPlace}
          onClick={() => setOpen({ is: 'week' })}
          text="Say where you are on each day"
        />
        <Step
          icon="habit"
          isDone={hasHabit}
          onClick={() => setOpen({ is: 'habit' })}
          text="Add a habit with a length"
        />
        <Step icon="plus" isDone={hasTask} onClick={e => newTask({}, e.currentTarget)} text="Write a first task" />
        <Step
          icon="copy"
          onClick={() => setOpen({ is: 'settings', part: 'import' })}
          text="Or bring your tasks from another app"
        />
      </ol>
    </section>
  )
}
