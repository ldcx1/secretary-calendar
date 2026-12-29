// The names of the hours, and the time of now. They stand still at the left while the days scroll to the side.
import { clockOf, minuteOf, timeText } from '../time.js'

const HOURS = Array.from({ length: 24 }, (_, hour) => hour * 60)
const HEIGHT_OF_NOW = 23 // Minutes. A name so near gives way to the time of now.
const MIDDLE_OF_MIDNIGHT = 10 // Minutes. Midnight stands below its line, because above it the day ends.
const HALF_OF_NOW = 10 // Minutes. At the two ends of the day, half of the time of now has no place.
const DAY = 24 * 60

const placeOf = minute => ({ top: `${(minute / DAY) * 100}%` })

const hourClass = (minute, now) => {
  const isNear = now !== null && Math.abs((minute || MIDDLE_OF_MIDNIGHT) - now) < HEIGHT_OF_NOW
  return `sh ${minute ? '' : 'midnight'} ${isNear ? 'near' : ''}`
}
const edgeOfDay = minute => {
  if (minute < HALF_OF_NOW) {
    return 'first'
  }
  return minute > DAY - HALF_OF_NOW ? 'last' : ''
}

export function Rail({ now }) {
  const minuteOfNow = now ? minuteOf(now) : null
  return (
    <div aria-hidden="true" className="rail">
      <div className="corner" />
      <div className="hours">
        {HOURS.map(minute => (
          <span className={hourClass(minute, minuteOfNow)} key={minute} style={placeOf(minute)}>
            {timeText(clockOf(minute))}
          </span>
        ))}
        {now && (
          <span className={`nt ${edgeOfDay(minuteOfNow)}`} style={placeOf(minuteOfNow)}>
            {timeText(now).replace(/ .m$/, '')}
          </span>
        )}
      </div>
    </div>
  )
}
