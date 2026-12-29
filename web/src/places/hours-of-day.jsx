import { Hours } from './hours.jsx'
import { MIDNIGHT, Parts } from './parts.jsx'
import { PlaceSelect } from './place-select.jsx'
import { DAY_ENDS } from './stay-words.js'

const around = (other, [from, to], place) => [
  ...(from === MIDNIGHT ? [] : [[MIDNIGHT, other]]),
  [from, place],
  ...(to === DAY_ENDS ? [] : [[to, other]]),
]

/** The places of a day in few lines. Some hours at one place are the same two lines as in the card of a stay. */
export function HoursOfDay({ parts, onChange, nowhere }) {
  const [[, first], middle, last] = parts
  const isOneBetween = parts.length === 3 && first === last[1]
  if (!isOneBetween) {
    return <Parts isSmall nowhere={nowhere} onChange={onChange} parts={parts} />
  }
  const [from, place] = middle
  const hours = [from, last[0]]
  return (
    <>
      <PlaceSelect label="Place" onChange={next => onChange(around(first, hours, next))} value={place} />
      <Hours
        hours={hours}
        isSaved
        onChange={next => onChange(next ? around(first, next, place) : [[MIDNIGHT, place]])}
      />
    </>
  )
}
