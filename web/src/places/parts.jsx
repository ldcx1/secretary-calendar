import { useApp } from '../app/context.js'
import { TimeField } from '../picker/time-field.jsx'
import { Button } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { PlaceSelect } from './place-select.jsx'

export const MIDNIGHT = '00:00'
const MOST_PARTS = 4
const HOURS_TO_THE_NEXT = 3
const LAST_HOUR = 23

export const NO_PLACE = [[MIDNIGHT, null]]

export const partsInOrder = parts => {
  if (parts.length === 1 && !parts[0][1]) {
    return []
  }
  const sorted = [...parts].sort(([a], [b]) => (a < b ? -1 : 1))
  return sorted.filter(([, place], n) => n === 0 || place !== sorted[n - 1][1])
}

const nextPart = (parts, places) => {
  const [hour, place] = parts.at(-1)
  const nextHour = String(Math.min(LAST_HOUR, +hour.slice(0, 2) + HOURS_TO_THE_NEXT)).padStart(2, '0')
  const other = places.find(({ id }) => id !== place)
  return [parts.length === 1 ? '13:00' : `${nextHour}:00`, other?.id || null]
}

function PlaceChoice({ chosen, onChange, hasFirstFocus }) {
  const { start } = useApp()
  return (
    <div aria-label="Place" className="places" role="radiogroup">
      {[...start.places, { id: null, name: 'No place' }].map(({ id, name, color }, n) => (
        <button
          aria-checked={chosen === id}
          className={id ? `place c-${color}` : 'place'}
          data-first={hasFirstFocus && n === 0 ? '' : undefined}
          key={id || 'none'}
          onClick={() => onChange(id)}
          role="radio"
          type="button"
        >
          {id && <i className="swatch" />}
          {name}
          {chosen === id && <Icon name="check" size={14} />}
        </button>
      ))}
    </div>
  )
}

function LaterPart({ part: [hour, place], onChange, onRemove }) {
  return (
    <div className="then">
      <span>From</span>
      <TimeField name="Time when the place changes" onChange={next => next && onChange([next, place])} value={hour} />
      <PlaceSelect label="Place after this hour" onChange={next => onChange([hour, next])} value={place} />
      <Button icon="close" label="Take this hour away" onClick={onRemove} />
    </div>
  )
}

/** `isSmall`: the first place is one line too, and not a button for each place. */
export function Parts({ parts, onChange, hasFirstFocus, isSmall }) {
  const { start } = useApp()
  const [first, ...later] = parts.length ? parts : NO_PLACE
  const all = [first, ...later]
  const [firstHour, firstPlace] = first
  const change = (n, part) => onChange(all.with(n, part))
  const setFirst = id => change(0, [later.length ? firstHour : MIDNIGHT, id])
  return (
    <div className="parts">
      {isSmall ? (
        <PlaceSelect label="Place" onChange={setFirst} value={firstPlace} />
      ) : (
        <PlaceChoice chosen={firstPlace} hasFirstFocus={hasFirstFocus} onChange={setFirst} />
      )}
      {later.map((part, n) => (
        <LaterPart
          key={n}
          onChange={next => change(n + 1, next)}
          onRemove={() => onChange(all.toSpliced(n + 1, 1))}
          part={part}
        />
      ))}
      {all.length < MOST_PARTS && firstPlace && all.at(-1)[0] < `${LAST_HOUR}:00` && (
        <button className="link" onClick={() => onChange([...all, nextPart(all, start.places)])} type="button">
          Another place from an hour on
        </button>
      )}
    </div>
  )
}
