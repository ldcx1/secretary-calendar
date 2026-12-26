import { useState } from 'react'
import { useApp } from '../app/context.js'
import { overlapWords } from '../inside.js'
import { TimeField } from '../picker/time-field.jsx'
import { addDays, addMinutes, daysBetween, dayShort, timeText, usualLength } from '../time.js'
import { DayField, Field } from '../ui/field.jsx'
import { nextQuarterToday } from './free-hours.js'
import { QuickAnswers } from './quick-answers.jsx'

const NO_TIME = { noTime: true, time: null }

// A click on a button closes the lists of the field before it. So a field takes back only its own name.
const useOpenLists = () => {
  const [openLists, setOpenLists] = useState(null)
  const turnListsOf = field => isOpen =>
    setOpenLists(current => {
      if (isOpen) {
        return field
      }
      return current === field ? null : current
    })
  return [openLists, turnListsOf]
}

export function When({ draft, blocks, save }) {
  const { now, start } = useApp()
  const { answer, change, isAsking, title, values } = draft
  const [openLists, turnListsOf] = useOpenLists()
  const { day, time, lastDay } = values
  const isToday = day === now.slice(0, 10)
  const usualStart = isToday ? nextQuarterToday(now) : start.settings.day_start

  const moveDay = to => {
    const isLonger = to && day && lastDay > day
    answer(isLonger ? { day: to, lastDay: addDays(lastDay, daysBetween(day, to)) } : { day: to })
  }
  const answerNoTime = event => {
    if (/^[nN-]$/.test(event.key) && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      const take = isAsking ? save : answer
      take(NO_TIME)
    }
  }
  // While the calendar asks for the time, a button is the answer, and the form is saved with it.
  const takeAnswer = given => {
    const take = isAsking && title.text.trim() ? save : answer
    take(given)
  }

  return (
    <div aria-label="When" className={`when ${isAsking ? 'asking' : ''}`} role="group">
      <Field label="Day">
        <DayField onChange={moveDay} value={day} />
      </Field>
      <TimeField
        opensWithFocus={isAsking}
        disabled={!day}
        inputRef={draft.timeField}
        label={isAsking ? 'What time?' : 'Time'}
        openAt={blocks.free[0] || usualStart}
        onChange={to => change({ time: to, noTime: to ? false : values.noTime })}
        onEnter={isAsking ? to => save({ time: to, noTime: false }) : undefined}
        onKeyDown={answerNoTime}
        onOpen={turnListsOf('time')}
        value={time}
      />
      <TimeField
        kind="length"
        label="Length"
        openAt={usualLength(start.settings, values.list_id)}
        onChange={minutes => change({ minutes })}
        onOpen={turnListsOf('length')}
        value={time || values.minutes ? draft.minutes : null}
      />
      <QuickAnswers draft={draft} free={blocks.free} onTime={takeAnswer} openLists={openLists} />
      <WhenInWords draft={draft} onNoTime={takeAnswer} overlapping={blocks.overlapping} />
      {draft.hasNoTime && <LastDay draft={draft} />}
    </div>
  )
}

const timeInWords = ({ hasNoTime, minutes, values: { day, time } }) => {
  if (time) {
    return `, ${timeText(time)} to ${timeText(addMinutes(`${day}T${time}`, minutes))}`
  }
  return hasNoTime ? ', the whole day' : ''
}

function Words({ draft, overlapping }) {
  const { day } = draft.values
  if (!day) {
    return 'Without a day. It waits in the panel at the side.'
  }
  return (
    <>
      {dayShort(day)}
      {timeInWords(draft)}
      {overlapping.length > 0 && `. ${overlapWords(overlapping)}`}
    </>
  )
}

function WhenInWords({ draft, overlapping, onNoTime }) {
  const { narrow } = useApp()
  const { answer, hasNoTime, isAsking, values } = draft
  return (
    <div className="under-when">
      <p className={`info ${overlapping.length ? 'bad' : ''}`}>
        <Words draft={draft} overlapping={overlapping} />
      </p>
      {values.day && (
        <span className="none-of">
          <button
            aria-pressed={!!hasNoTime}
            onClick={() => onNoTime({ noTime: isAsking || !hasNoTime, time: null })}
            title="Only the day. Key: N in the field of the time"
            type="button"
          >
            No time{isAsking && !narrow && <kbd>N</kbd>}
          </button>
          <button
            onClick={() => answer({ day: null, time: null, noTime: false })}
            title="Keep it in the panel at the side"
            type="button"
          >
            No day
          </button>
        </span>
      )}
    </div>
  )
}

const LastDay = ({ draft: { change, values } }) => (
  <Field label="Last day">
    <DayField
      min={values.day}
      onChange={lastDay => change({ lastDay })}
      value={values.lastDay && values.lastDay >= values.day ? values.lastDay : values.day}
    />
  </Field>
)
