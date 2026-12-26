import { Fragment, useState } from 'react'
import { useApp } from '../app/context.js'
import { addDays, DAYS, minuteOf, MINUTES_OF_A_DAY } from '../time.js'
import { AsTable, cellWords, Scale, shadeOf, sumBy, walk } from './map.jsx'
import { amountWords, hourWords } from './words.js'

const slotOf = (day, hour) => `${day}-${hour}`
const partsOf = slot => slot.split('-').map(Number)
const slotWords = slot => {
  const [day, hour] = partsOf(slot)
  return `${DAYS[day]}, ${hourWords(hour)} to ${hourWords(hour + 1)}`
}

const hoursShown = ({ day_start, day_end }, cells) => {
  const used = cells.filter(cell => cell.amount).map(cell => partsOf(cell.at)[1])
  const end = minuteOf(day_end) || MINUTES_OF_A_DAY // "00:00" is midnight
  const low = Math.min(+day_start.slice(0, 2), ...used)
  const high = Math.max(Math.ceil(end / 60), ...used.map(hour => hour + 1))
  return Array.from({ length: high - low }, (_, n) => low + n)
}
const daysFrom = first => DAYS.map((_, n) => (first + n) % 7)

export function Hours({ data, cells, measure, only, behind, table }) {
  const { start } = useApp()
  const [pointed, setPointed] = useState(null)
  const sums = sumBy(cells, 'at')
  const hours = hoursShown(start.settings, cells)
  const days = daysFrom(start.settings.first_day)
  if (table) {
    return (
      <AsTable
        caption={`${measure} by hour and day of the week, in the last 12 weeks`}
        columns={days.map(day => ({ key: day, name: DAYS[day].slice(0, 3) }))}
        corner="Hour"
        rows={hours.map(hour => ({
          key: hour,
          name: hourWords(hour),
          cells: days.map(day => cellWords(measure, sums[slotOf(day, hour)])),
        }))}
      />
    )
  }
  const [strongest, most] = Object.entries(sums).sort((a, b) => b[1] - a[1])[0] || [null, 0]
  const shown = pointed || (most ? strongest : null)
  const open = slot => {
    const [weekday, hour] = partsOf(slot)
    const span = { from: data.hours_from, to: addDays(data.week, 7) }
    behind(slotWords(slot), { measure, ...span, weekday, hour, of: only })
  }
  return (
    <>
      <p className="readout">
        {shown ? (
          <>
            <b>{slotWords(shown)}</b>
            <span>
              {pointed ? '' : 'The strongest hour: '}
              {amountWords(measure, sums[shown] || 0)} in 12 weeks
            </span>
          </>
        ) : (
          <span>Nothing in the last 12 weeks.</span>
        )}
      </p>
      <Grid
        days={days}
        slotForTab={strongest || slotOf(days[0], hours[0])}
        hours={hours}
        measure={measure}
        most={Math.max(1, most)}
        onOpen={open}
        onPoint={setPointed}
        shown={shown}
        sums={sums}
      />
      <Scale>Choose an hour to see what is in it.</Scale>
    </>
  )
}

function Grid({ days, hours, sums, most, measure, slotForTab, shown, onOpen, onPoint }) {
  const { narrow } = useApp()
  const dayName = day => DAYS[day].slice(0, narrow ? 2 : 3)
  const hourName = hour => (hour % 2 === 0 ? hourWords(hour) : '')
  const across = narrow ? { all: days, name: dayName } : { all: hours, name: hourName }
  const down = narrow ? { all: hours, name: hourName } : { all: days, name: dayName }
  const cell = slot => (
    <button
      aria-label={`${slotWords(slot)}: ${amountWords(measure, sums[slot] || 0)}`}
      className={`v${shadeOf(sums[slot], most)} ${shown === slot ? 'on' : ''}`}
      key={slot}
      onClick={() => onOpen(slot)}
      onFocus={() => onPoint(slot)}
      onPointerEnter={() => onPoint(slot)}
      tabIndex={slotForTab === slot ? 0 : -1}
      type="button"
    />
  )
  return (
    <div
      aria-label={`${measure} by hour and day of the week`}
      className={`hours ${narrow ? 'tall' : ''}`}
      onKeyDown={e => walk(e, 1, across.all.length)}
      onPointerLeave={() => onPoint(null)}
      role="group"
      style={{ '--n': across.all.length }}
    >
      <i />
      {across.all.map(x => (
        <em key={x}>{across.name(x)}</em>
      ))}
      {down.all.map(y => (
        <Fragment key={y}>
          <em>{down.name(y)}</em>
          {across.all.map(x => cell(narrow ? slotOf(x, y) : slotOf(y, x)))}
        </Fragment>
      ))}
    </div>
  )
}
