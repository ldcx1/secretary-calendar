// The hours of a place on one day, in the mode "Places": its name, and a grip where the place changes.
import { hoursText, nameOfPlace } from '../places/stay-words.js'
import { clockOf, minuteOf, MINUTES_OF_A_DAY, timeText } from '../time.js'
import { placeOf, pointOf } from '../ui/box.js'
import { button, element } from './draw.js'

const STEP = 15 // minutes
const SHORTEST = 2 * STEP // minutes. A shorter part has no room for its name

const clamp = (value, least, most) => Math.max(least, Math.min(value, most))

const limitsOf = ({ index, parts }) => ({
  least: minuteOf(parts[index - 1][0]) + STEP,
  most: (parts[index + 1] ? minuteOf(parts[index + 1][0]) : MINUTES_OF_A_DAY) - STEP,
})

const followPull = (grip, band, { onHint, onDone }) => {
  const lane = grip.closest('.ln')
  const { least, most } = limitsOf(band)
  const usual = minuteOf(band.parts[band.index][0])
  const pixelsOfAMinute = placeOf(lane).height / MINUTES_OF_A_DAY
  let minute = usual

  const move = event => {
    const down = pointOf(event, lane).y - placeOf(lane).top
    minute = clamp(Math.round(down / pixelsOfAMinute / STEP) * STEP, least, most)
    grip.style.translate = `0 ${(minute - usual) * pixelsOfAMinute}px`
    onHint(clockOf(minute))
  }
  const stop = () => {
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', letGo)
    removeEventListener('pointercancel', cancel)
    removeEventListener('keydown', cancelWithEscape, true)
    grip.style.translate = ''
    onHint(null)
  }
  const letGo = () => {
    stop()
    if (minute !== usual) {
      onDone(clockOf(minute))
    }
  }
  const cancel = () => stop()
  const cancelWithEscape = event => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      cancel()
    }
  }
  addEventListener('pointermove', move)
  addEventListener('pointerup', letGo)
  addEventListener('pointercancel', cancel)
  addEventListener('keydown', cancelWithEscape, true)
}

const gripOf = (band, latest) => {
  const { day, index, parts } = band
  const before = parts[index - 1][1]
  // The card of the day has the same hour as a field, for a keyboard and a screen reader.
  const grip = button('edge', { tabindex: -1, 'aria-hidden': 'true', title: 'Pull it to another hour' }, element('i'))
  const onHint = hour => {
    const { onHint: say, places } = latest()
    say(hour && `${nameOfPlace(places, before)} until ${timeText(hour)}`)
  }
  const onDone = hour => latest().app.arranging?.changeDays([day], parts.with(index, [hour, parts[index][1]]))
  // The calendar library would begin a new time here.
  grip.addEventListener('mousedown', event => event.stopPropagation())
  grip.addEventListener('touchstart', event => event.stopPropagation(), { passive: true })
  grip.addEventListener('click', event => event.stopPropagation())
  grip.addEventListener('pointerdown', event => {
    if (!event.button) {
      event.preventDefault()
      followPull(grip, band, { onHint, onDone })
    }
  })
  return grip
}

export const bandContent = (band, latest) => {
  const { index, parts } = band
  const [from, place] = parts[index]
  const to = parts[index + 1]?.[0] || '24:00'
  const isAllDay = parts.length === 1
  const hasRoom = to === '24:00' || minuteOf(to) - minuteOf(from) >= SHORTEST
  const name = element(
    'span',
    'band',
    element('b', '', nameOfPlace(latest().places, place)),
    !isAllDay && element('small', '', ` ${hoursText([from, to])}`),
  )
  return [hasRoom && name, index > 0 && gripOf(band, latest)].filter(Boolean)
}
