import { useApp } from '../app/context.js'
import { door, post } from '../door.js'
import {
  dayLong,
  dayMonth,
  DAYS,
  dayShort,
  fromToText,
  length,
  minuteOf,
  MINUTES_OF_A_DAY,
  timeText,
  weekday,
} from '../time.js'
import { Button } from '../ui/button.jsx'
import { Dot } from '../ui/icon.jsx'
import { TextArea } from '../ui/input.jsx'
import { useStored } from '../ui/stored.js'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

const usualWords = ({ low, high }) => {
  if (low === null) {
    return ''
  }
  return ` ${low === high ? `${low} is` : `${low} to ${high} are`} usual in a week.`
}

export const DoneCard = ({ week }) => {
  const all = week.tasks + week.habits
  return (
    <>
      <p className="huge">{all}</p>
      <h2>{all === 1 ? 'thing is done' : 'things are done'}</h2>
      <p>
        {plural(week.tasks, 'task', 'tasks')} and {plural(week.habits, 'habit', 'habits')}.{usualWords(week)}
      </p>
      <SevenDays days={week.days} />
      {week.places.length > 1 && (
        <p className="keys-of">
          {week.places.map(({ name, color }) => (
            <span key={name}>
              <Dot color={color} />
              {name}
            </span>
          ))}
        </p>
      )}
      {week.wrote && (
        <p className="wrote">
          <small>On {dayMonth(week.wrote.day)} you wrote</small>“{week.wrote.text}”
        </p>
      )}
    </>
  )
}

const SevenDays = ({ days }) => {
  const most = Math.max(1, ...days.map(({ done }) => done))
  return (
    <ul aria-label="Done on each day" className="seven">
      {days.map(({ day, done, place }) => {
        const name = DAYS[weekday(day)]
        return (
          <li aria-label={`${name}: ${done}`} className={`c-${place || 'gray'}`} key={day}>
            <b>{done || ''}</b>
            <i style={{ height: `${(done / most) * 100}%` }} />
            <em>{name.slice(0, 2)}</em>
          </li>
        )
      })}
    </ul>
  )
}

const LISTS_SHOWN = 5
const minutesOf = lists => lists.reduce((sum, { minutes }) => sum + minutes, 0)

const withRest = lists => {
  const others = lists.slice(LISTS_SHOWN)
  const rest = { of: 'rest', name: 'Other', color: 'gray', minutes: minutesOf(others) }
  return others.length ? [...lists.slice(0, LISTS_SHOWN), rest] : lists
}

export const TimeCard = ({ week }) => {
  const all = minutesOf(week.time)
  if (!all) {
    return (
      <>
        <h2>No measured time in this week</h2>
        <p>Start a focus on a task, or give your tasks an hour. Then you see here where the time went.</p>
      </>
    )
  }
  const lists = withRest(week.time)
  return (
    <>
      <h2>
        {length(all)}, and most of it for {week.time[0].name}
      </h2>
      <div aria-hidden="true" className="whole">
        {lists.map(({ of, color, minutes }) => (
          <i className={`c-${color}`} key={of} style={{ flexGrow: minutes }} />
        ))}
      </div>
      <ul className="legend">
        {lists.map(({ of, name, color, minutes }) => (
          <li className={`c-${color}`} key={of}>
            <i className="dot" />
            <span>{name}</span>
            <b>{length(minutes)}</b>
          </li>
        ))}
      </ul>
    </>
  )
}

const percentOfDay = minutes => minutes / (MINUTES_OF_A_DAY / 100)

export const FocusCard = ({ week }) => {
  const { best } = week
  if (!best) {
    return (
      <>
        <h2>No focus round in this week</h2>
        <p>Some weeks are made of many small things.</p>
      </>
    )
  }
  const start = percentOfDay(minuteOf(best.start))
  const width = Math.max(2, percentOfDay(best.minutes))
  return (
    <>
      <p className="huge">{length(best.minutes)}</p>
      <h2>{best.title}</h2>
      <p>
        {dayLong(best.day)}, {fromToText(best.start, best.end)}. The longest focus of the week.
      </p>
      <div aria-hidden="true" className={`one-day c-${best.color}`}>
        <i style={{ left: `${start}%`, width: `${width}%` }} />
        <em>{timeText('00:00')}</em>
        <em>{timeText('12:00')}</em>
        <em>{timeText('24:00')}</em>
      </div>
    </>
  )
}

const THINGS_SHOWN = 6

export const WentOnCard = ({ week }) => {
  const { setOpen, where } = useApp()
  const things = week.went_on
  if (!things.length) {
    return (
      <>
        <h2>Nothing went into the next days</h2>
        <p>What you planned had its place in this week.</p>
      </>
    )
  }
  const open = ({ owner }) => setOpen({ is: 'item', at: where(null), id: owner.split(':')[1] })
  const endWords = ({ say, day }) => (say === 'done' ? 'done since' : say || dayShort(day))
  return (
    <>
      <h2>{plural(things.length, 'thing', 'things')} went into the next days</h2>
      <p>That is normal. Is one of them not needed any more?</p>
      <ul className="legend go">
        {things.slice(0, THINGS_SHOWN).map(thing => (
          <li className={`c-${thing.color}`} key={thing.owner}>
            <button onClick={() => open(thing)} type="button">
              <i className="dot" />
              <span>{thing.title}</span>
              <b>{endWords(thing)}</b>
            </button>
          </li>
        ))}
      </ul>
      {things.length > THINGS_SHOWN && <p>And {things.length - THINGS_SHOWN} more.</p>}
    </>
  )
}

export const QuestionCard = () => {
  const { act, close } = useApp()
  const [text, setText] = useStored(door.storage, 'look-back', '') // It stays until it is a task or a note.
  const answer = text.trim()
  const keep = async (kind, said) => {
    const title = answer.split('\n')[0].slice(0, 200)
    close()
    if (await act(() => post('/item', { title, note: answer, kind, tags: ['look-back'] }), said)) {
      setText('')
    }
  }
  return (
    <>
      <h2>What do you want to do in another way next week?</h2>
      <TextArea
        aria-label="Your answer"
        maxLength={1000}
        onChange={e => setText(e.target.value)}
        placeholder="One small thing is enough"
        rows={4}
        value={text}
      />
      <div className="with">
        <Button disabled={!answer} kind="main" onClick={() => keep('task', 'A new task without a day')}>
          Make it a task
        </Button>
        <Button disabled={!answer} kind="line" onClick={() => keep('note', 'Kept as a note')}>
          Keep it as a note
        </Button>
      </div>
      <p>You see it again in the next look back.</p>
    </>
  )
}
