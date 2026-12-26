import { useLayoutEffect, useRef, useState } from 'react'
import { useApp } from '../app/context.js'
import { addDays, dayMonth, DAYS, dayShort, monthName, range } from '../time.js'
import { AsTable, cellWords, Scale, shadeOf, sumBy, walk } from './map.jsx'
import { amountWords } from './words.js'

const weeksOf = days => {
  const weeks = []
  for (let n = 0; n < days.length; n += 7) {
    weeks.push(days.slice(n, n + 7))
  }
  return weeks
}

// One very full day does not make all the others pale: only 5 of 100 days are over this amount.
const usualMost = sums => {
  const amounts = Object.values(sums)
    .filter(Boolean)
    .sort((a, b) => a - b)
  return amounts[Math.floor(amounts.length * 0.95)] || 1
}

export function Year({ data, cells, measure, table }) {
  const { start } = useApp()
  const [pointed, setPointed] = useState(null)
  const sums = sumBy(cells, 'at')
  const weeks = weeksOf(range(data.year_from, addDays(data.week, 7)))
  if (table) {
    const names = DAYS.map((_, n) => DAYS[(start.settings.first_day + n) % 7])
    const used = weeks.filter(week => week.some(day => sums[day]))
    return (
      <AsTable
        caption={`${measure} of each day`}
        columns={names.map(name => ({ key: name, name: name.slice(0, 3) }))}
        corner="Week"
        rows={used.reverse().map(week => ({
          key: week[0],
          name: dayMonth(week[0]),
          cells: week.map(day => cellWords(measure, sums[day])),
        }))}
      />
    )
  }
  return (
    <YearMap measure={measure} onPoint={setPointed} pointed={pointed} since={data.since} sums={sums} weeks={weeks} />
  )
}

function YearMap({ weeks, sums, measure, since, pointed, onPoint }) {
  const box = useRef(null)
  useLayoutEffect(() => {
    box.current.scrollLeft = box.current.scrollWidth
  }, [])
  const most = usualMost(sums)
  const amounts = Object.values(sums)
  const total = amounts.reduce((sum, amount) => sum + amount, 0)
  const days = amounts.filter(Boolean).length
  return (
    <>
      <p className="readout">
        {pointed ? (
          <>
            <b>{dayShort(pointed)}</b>
            <span>{amountWords(measure, sums[pointed] || 0)}</span>
          </>
        ) : (
          <>
            <b>{amountWords(measure, total)}</b>
            <span>
              on {days} {days === 1 ? 'day' : 'days'} of the last year
            </span>
          </>
        )}
      </p>
      <div className="year-map" ref={box}>
        <div
          aria-label={`${measure} of each day of the last year`}
          className="squares"
          onKeyDown={e => walk(e, 7, 1)}
          onPointerLeave={() => onPoint(null)}
          role="group"
        >
          {weeks.map((week, n) => (
            <span className="col" key={week[0]}>
              <em>{monthOver(week, weeks[n - 1])}</em>
              {week.map(day => (
                <Day
                  key={day}
                  day={day}
                  label={`${dayShort(day)}: ${amountWords(measure, sums[day] || 0)}. Open the day`}
                  onPoint={onPoint}
                  shade={shadeOf(sums[day], most)}
                  since={since}
                />
              ))}
            </span>
          ))}
        </div>
      </div>
      <Scale>Choose a day to open it in the calendar.</Scale>
    </>
  )
}

const monthOf = day => day.slice(5, 7)

// The name of a month stands over its first week. A month that ends in the first column has no space for its name.
const monthOver = (week, before) => {
  const [first] = week
  const hasName = before ? monthOf(first) !== monthOf(before[0]) : monthOf(first) === monthOf(week.at(-1))
  return hasName ? monthName(first).slice(0, 3) : ''
}

const Day = ({ day, label, shade, since, onPoint }) => {
  const { now, goDay } = useApp()
  const today = now.slice(0, 10)
  if (day > today) {
    return <i />
  }
  const past = day < since ? 'before' : ''
  return (
    <button
      aria-label={label}
      className={`v${shade} ${day === today ? 'is-today' : past}`}
      onClick={() => goDay(day)}
      onFocus={() => onPoint(day)}
      onPointerEnter={() => onPoint(day)}
      tabIndex={day === today ? 0 : -1}
      type="button"
    />
  )
}
