import { is12 } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Wheel } from './wheel.jsx'

const twoDigits = number => String(number).padStart(2, '0')
const hourPart = time => +time.slice(0, 2)
const minutePart = time => +time.slice(3)

const TIME = {
  lists: [
    { name: 'Hour', count: 24, textOf: twoDigits, signBehind: ':' },
    { name: 'Minute', count: 60, textOf: twoDigits },
  ],
  linesOf: time => [hourPart(time), minutePart(time)],
  valueOf: ([hour, minute]) => `${twoDigits(hour)}:${twoDigits(minute)}`,
}
const TIME_WITH_HALVES = {
  lists: [
    { name: 'Hour', count: 12, textOf: hour => String(hour || 12), signBehind: ':' },
    { name: 'Minute', count: 60, textOf: twoDigits },
    { name: 'Morning or afternoon', count: 2, textOf: half => ['am', 'pm'][half] },
  ],
  linesOf: time => [hourPart(time) % 12, minutePart(time), hourPart(time) < 12 ? 0 : 1],
  valueOf: ([hour, minute, half]) => `${twoDigits(hour + 12 * half)}:${twoDigits(minute)}`,
}
const LENGTH = {
  lists: [
    { name: 'Hours', count: 25, textOf: String, signBehind: 'h' },
    { name: 'Minutes', count: 60, textOf: twoDigits, signBehind: 'min' },
  ],
  linesOf: minutes => [Math.floor(minutes / 60), minutes % 60],
  valueOf: ([hours, minutes]) => hours * 60 + minutes,
}

const shapeOf = isTime => {
  if (!isTime) {
    return LENGTH
  }
  return is12() ? TIME_WITH_HALVES : TIME
}

export function Wheels({ isTime, value, label, onPick, onLastClicked, onWantsKeyboard, box, ...rest }) {
  const { lists, linesOf, valueOf } = shapeOf(isTime)
  const lines = linesOf(value)
  return (
    <div aria-label={`${label}: choose`} className="wheels" {...rest} ref={box} role="dialog">
      {lists.map(({ name, count, textOf, signBehind }, n) => (
        <span className="turn" key={name}>
          <Wheel
            at={lines[n]}
            count={count}
            name={name}
            onClicked={n === lists.length - 1 ? onLastClicked : undefined}
            onPick={line => onPick(valueOf(lines.with(n, line)))}
            textOf={textOf}
          />
          {signBehind && <i aria-hidden="true">{signBehind}</i>}
        </span>
      ))}
      {onWantsKeyboard && <Button icon="edit" label="Write it with the keyboard" onClick={onWantsKeyboard} />}
    </div>
  )
}
