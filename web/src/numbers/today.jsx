import { useApp } from '../app/context.js'
import { addDays, dayLong, timeText } from '../time.js'
import { Dot } from '../ui/icon.jsx'
import { DayLine } from './day-line.jsx'
import { isPlanned, scaleOf, staysOf } from './day-scale.js'
import { timeWords } from './words.js'

export function Today({ day, behind }) {
  const { now, places } = useApp()
  const planned = day.blocks.filter(isPlanned)
  const scale = scaleOf(day, planned, now)
  const stays = staysOf(day, places, scale)
  const open = (title, measure, words) => behind(title, { measure, from: day.day, to: addDays(day.day, 1) }, words)
  const openFocus = () => open('Focus today', 'focus')
  const openTasks = () => {
    const things = day.blocks.filter(block => block.kind !== 'event')
    open('Today', 'tasks', { list: [...things, ...day.more] })
  }
  return (
    <section aria-label="Today" className="today">
      <p className="eyebrow">
        {dayLong(day.day)}
        {stays.map(({ place }, n) => (
          <span className={`c-${place.color}`} key={n}>
            <Dot color={place.color} />
            {place.name}
          </span>
        ))}
      </p>
      <p className="say">
        <HowMuch day={day} onOpen={openTasks} />
        {day.focus > 0 && (
          <>
            , <Word onClick={openFocus}>{timeWords(day.focus)}</Word> of focus
          </>
        )}
        . <WhatNow day={day} />
      </p>
      <DayLine day={day} onFocus={openFocus} planned={planned} scale={scale} stays={stays} />
    </section>
  )
}

const Word = ({ onClick, children }) => (
  <button onClick={onClick} type="button">
    {children}
  </button>
)

const HowMuch = ({ day, onOpen }) => {
  if (!day.all) {
    return 'Nothing is planned for today'
  }
  const all = `${day.all} ${day.all === 1 ? 'thing' : 'things'}`
  return (
    <>
      <Word onClick={onOpen}>{day.done ? `${day.done} of ${day.all}` : all}</Word> {day.done ? 'done' : 'today'}
    </>
  )
}

const WhatNow = ({ day }) => {
  const { openBlock } = useApp()
  const { doing, next } = day
  if (!doing && !next) {
    const end = day.done === day.all ? 'The day is clear.' : 'Nothing else has an hour.'
    return day.all > 0 ? end : null
  }
  return (
    <>
      {doing && (
        <>
          Now <Word onClick={e => openBlock(doing, e.currentTarget)}>{doing.title}</Word> until {timeText(doing.end)}
          .{' '}
        </>
      )}
      {next && (
        <>
          {doing ? 'Then' : 'Next is'} <Word onClick={e => openBlock(next, e.currentTarget)}>{next.title}</Word> at{' '}
          {timeText(next.start)}.
        </>
      )}
    </>
  )
}
