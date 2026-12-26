import { useState } from 'react'
import { useApp } from '../app/context.js'
import { useLeave } from '../app/unsaved.jsx'
import { post } from '../door.js'
import { overlaps, overlapWords } from '../inside.js'
import { TimeField } from '../picker/time-field.jsx'
import { addMinutes, dayShort, length, minutesBetween, timeText } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Popover } from '../ui/window.jsx'
import { LengthChips } from './length-chips.jsx'
import { goalWords, whenWords } from './words.js'

const LENGTHS = [15, 30, 45, 60, 90, 120]

const spanOf = (day, time, minutes) => {
  if (!time) {
    return null
  }
  const start = `${day}T${time}`
  return { start, end: addMinutes(start, minutes) }
}

export function DayOfHabit({ at, block }) {
  const { start } = useApp()
  const habit = start.habits.find(h => block.owner === `habit:${h.id}`)
  return habit ? <DayCard at={at} block={block} habit={habit} /> : null
}

function DayCard({ at, block, habit }) {
  const { act, close, narrow } = useApp()
  const day = (block.start || block.key || block.day).slice(0, 10)
  const [time, setTime] = useState(block.start ? block.start.slice(11, 16) : habit.plan.time || null)
  const [minutes, setMinutes] = useState(block.start ? minutesBetween(block.start, block.end) : block.minutes)
  const hours = spanOf(day, time, minutes)
  const isChanged = !!hours && (hours.start !== block.start || hours.end !== block.end)
  const { leave, question } = useLeave(isChanged)

  const send = (change, text) => {
    const which = block.key ? { key: block.key } : { key: 'new', day }
    close()
    act(() => post(`/habit/${habit.id}/day`, { ...which, ...change }), text)
  }
  const save = () => send(hours, `${habit.name}: ${timeText(time)}, ${length(minutes)}. Only on this day`)
  const submit = e => {
    e.preventDefault()
    if (isChanged) {
      save()
    } else {
      close()
    }
  }
  return (
    <Popover at={at} label={block.title} narrow={narrow} onClose={leave}>
      <form className="card item" onSubmit={submit}>
        <div className="head">
          <i className={`swatch big habit c-${habit.color}`} />
          <div className="gap">
            <h3 className="title">{habit.name}</h3>
            <p className="quiet">
              {goalWords(habit.plan)}, {length(habit.plan.minutes)}, {whenWords(habit.plan)}
            </p>
          </div>
          <Button icon="close" label="Close" onClick={leave} />
        </div>
        <div className="in">
          <div aria-label="When" className="when" role="group">
            <WhenFields day={day} minutes={minutes} onMinutes={setMinutes} onTime={setTime} time={time} />
            <Overlaps block={block} isFrame={!!habit.plan.frame} hours={hours} />
          </div>
          <StateButtons block={block} hours={isChanged ? hours : null} name={habit.name} onSave={save} onSend={send} />
        </div>
        {question ? (
          <footer>{question}</footer>
        ) : (
          <Foot block={block} habit={habit} isChanged={isChanged} onSave={save} onSend={send} />
        )}
      </form>
    </Popover>
  )
}

function WhenFields({ day, time, minutes, onTime, onMinutes }) {
  const { start } = useApp()
  const [isMeasuring, setMeasuring] = useState(false)
  return (
    <>
      <div className="field">
        <span>Day</span>
        <b className="still">{dayShort(day)}</b>
      </div>
      <TimeField
        label="Time"
        openAt={start.settings.day_start}
        onChange={value => value && onTime(value)}
        value={time}
      />
      <TimeField
        kind="length"
        label="Length"
        max={720}
        onChange={value => value && onMinutes(value)}
        onOpen={setMeasuring}
        value={minutes}
      />
      {isMeasuring && (
        <div className="quick">
          <LengthChips lengths={LENGTHS} minutes={minutes} onChange={onMinutes} />
        </div>
      )}
    </>
  )
}

const insideWords = count => {
  if (!count) {
    return 'Nothing stands inside.'
  }
  return count === 1
    ? '1 thing stands inside, and stays where it is.'
    : `${count} things stand inside, and stay where they are.`
}

const Overlaps = ({ block, hours, isFrame }) => {
  const { data } = useApp()
  const blocks = data?.blocks || []
  const found = hours ? overlaps(blocks, { ...block, ...hours }) : []
  const isInside = other =>
    !other.frame && other.start && !other.all_day && other.start < hours.end && hours.start < other.end
  return (
    <p className={`info ${found.length ? 'bad' : ''}`}>
      {overlapWords(found) || 'Only this day changes.'}
      {isFrame && hours && ` ${insideWords(blocks.filter(isInside).length)}`}
    </p>
  )
}

const StateButtons = ({ block, name, hours, onSave, onSend }) => {
  const { act, close } = useApp()
  const isDone = block.state === 'done'
  const isSkipped = block.state === 'skipped'
  const reopen = hours => onSend({ ...hours, state: 'open' }, `Open again: ${name}`)
  const toggleDone = () => (isDone ? reopen(hours) : onSend({ ...hours, state: 'done' }, `Done: ${name}`))
  const toggleSkipped = () =>
    isSkipped ? reopen() : onSend({ state: 'skipped' }, `Skipped on this day: ${name}. The streak stays`)
  const focus = () => {
    if (hours) {
      onSave()
    }
    close()
    act(() => post('/focus', { owner: block.owner, key: block.key, kind: 'stopwatch' }), 'The focus runs')
  }
  return (
    <div className="three">
      <Button data-first="" icon="check" kind={isDone ? 'main' : 'line'} onClick={toggleDone}>
        {isDone ? 'Done' : 'Mark done'}
      </Button>
      <Button icon="skip" kind={isSkipped ? 'main' : 'line'} onClick={toggleSkipped}>
        {isSkipped ? 'Skipped' : 'Skip'}
      </Button>
      <Button icon="play" kind="line" onClick={focus}>
        Focus
      </Button>
    </div>
  )
}

const Foot = ({ block, habit, isChanged, onSave, onSend }) => {
  const { narrow, setOpen, discuss, canTalk } = useApp()
  // "2026-12-28~a1": the habit has no fixed days. A fixed day can only be skipped.
  const hasNoFixedDay = block.key?.includes('~')
  const talk = () => {
    if (isChanged) {
      onSave()
    }
    discuss(block.owner, { key: block.key })
  }
  return (
    <footer>
      <button className="link" onClick={() => setOpen({ is: 'habit', id: habit.id })} type="button">
        Change the habit
      </button>
      {canTalk && (
        <Button icon={narrow ? null : 'talk'} kind="line" onClick={talk}>
          Discuss
        </Button>
      )}
      <span className="gap" />
      {hasNoFixedDay && (
        <Button
          icon="trash"
          label="Take this block away"
          onClick={() => onSend({ state: 'gone' }, `Taken away: ${habit.name}`)}
        />
      )}
      <Button disabled={!isChanged} kind="main" type="submit">
        Save
      </Button>
    </footer>
  )
}
