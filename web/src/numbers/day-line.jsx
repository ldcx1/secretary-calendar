import { useLayoutEffect, useRef } from 'react'
import { useApp } from '../app/context.js'
import { fromToText } from '../time.js'
import { Icon } from '../ui/icon.jsx'
import { hoursOn, inLanes, marksOf } from './day-scale.js'
import { hourWords, minutesFrom } from './words.js'

// A name stands in its block only when all of it fits. The mouse and a screen reader find it in each block.
const useNamesThatFit = (field, day) => {
  useLayoutEffect(() => {
    const look = () => {
      for (const block of field.current?.querySelectorAll('.plan button') || []) {
        const name = block.firstChild
        const fits = name.scrollWidth <= name.clientWidth && name.scrollHeight <= block.clientHeight
        block.dataset.name = fits ? 'fits' : 'long'
      }
    }
    const watch = new ResizeObserver(look)
    look()
    if (field.current) {
      watch.observe(field.current)
    }
    document.fonts?.ready.then(look)
    return () => watch.disconnect()
  }, [day])
}

// So wide that you see it, and with a gap to the next one.
const boxOf = ({ minute, left, width }, { start, end }) => {
  const from = minute(start)
  return { left: left(from), width: `max(5px, ${width(from, minute(end))} - 2px)` }
}

export function DayLine({ day, planned, scale, stays, onFocus }) {
  const { now } = useApp()
  const field = useRef(null)
  const hasDone = day.focused.length > 0 || marksOf(day, planned, scale).length > 0
  const isEmpty = !planned.length && !hasDone
  useNamesThatFit(field, day)
  if (isEmpty) {
    return null
  }
  return (
    <div aria-label="The day from morning to night" className={`dayline ${hasDone ? '' : 'only-plan'}`} role="group">
      <span aria-hidden="true" className="side-name">
        Plan
      </span>
      {hasDone && (
        <span aria-hidden="true" className="side-name real">
          Done
        </span>
      )}
      <div className="field-of" ref={field}>
        {stays.map(({ start, end, place }, n) => (
          <i
            className={`where-you c-${place.color}`}
            key={n}
            style={{ left: scale.left(start), width: scale.width(start, end) }}
          />
        ))}
        {hoursOn(scale).map(at => (
          <span className="hour" key={at} style={{ left: scale.left(at) }}>
            <em>{hourWords(at / 60)}</em>
          </span>
        ))}
        <Plan planned={planned} scale={scale} />
        {hasDone && <Done day={day} onFocus={onFocus} planned={planned} scale={scale} />}
        <i aria-hidden="true" className="now-line" style={{ left: scale.left(minutesFrom(day.day, now)) }} />
      </div>
    </div>
  )
}

const blockWords = ({ title, start, end, state }) =>
  `${title}, ${fromToText(start, end)}${state === 'done' ? ', done' : ''}`

const Plan = ({ planned, scale }) => {
  const { openBlock } = useApp()
  const { placed, lanes } = inLanes(planned)
  return (
    <div className="lane plan">
      {placed.map(({ block, lane }) => (
        <button
          aria-label={blockWords(block)}
          className={`c-${block.color} s-${block.state} k-${block.kind}`}
          key={`${block.owner}${block.key}`}
          onClick={e => openBlock(block, e.currentTarget)}
          style={{
            ...boxOf(scale, block),
            top: `${(lane / lanes) * 100}%`,
            height: `calc(${100 / lanes}% - 2px)`,
          }}
          title={blockWords(block)}
          type="button"
        >
          <span>{block.title}</span>
        </button>
      ))}
    </div>
  )
}

const Done = ({ day, planned, scale, onFocus }) => (
  <div className="lane real">
    {day.focused.map((focus, n) => (
      <button
        aria-label={`Focus: ${focus.title}, ${fromToText(focus.start, focus.end)}`}
        className={`c-${focus.color}`}
        key={n}
        onClick={onFocus}
        style={boxOf(scale, focus)}
        title={`${focus.title}, ${fromToText(focus.start, focus.end)}`}
        type="button"
      />
    ))}
    {marksOf(day, planned, scale).map(({ color, title, minute }, n) => (
      <i
        aria-hidden="true"
        className={`tick c-${color}`}
        key={n}
        style={{ left: scale.left(minute) }}
        title={`Done: ${title}`}
      >
        <Icon name="check" size={10} />
      </i>
    ))}
  </div>
)
