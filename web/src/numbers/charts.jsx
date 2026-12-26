// The values of a chart also stand in the table of the window behind it. A colour means the list, the habit or the
// place that has it in the calendar. `on` marks what the sentence is about. The others are quiet.
import { useLayoutEffect, useRef, useState } from 'react'
import { dayMonth, daysBetween } from '../time.js'

const HEIGHT = 132

export const Chart = ({ chart }) => {
  const Kind = { columns: Columns, dots: Dots, bars: Bars, strip: Strip, jumps: Jumps }[chart.kind]
  return Kind ? <Kind {...chart} /> : null
}

export const tableOf = chart => {
  if (chart.kind === 'jumps') {
    return chart.days.map((day, n) => [n ? `Move ${n}` : 'First', dayMonth(day)])
  }
  return (chart.cols || chart.rows).map(row => [nameOf(row), row.say])
}

const nameOf = row => row.long || row.name
const allWords = rows => rows.map(row => `${nameOf(row)}: ${row.say}`).join(', ')

function FullWidthPicture({ label, draw }) {
  const box = useRef(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const look = () => setWidth(Math.floor(box.current?.clientWidth || 0))
    const watch = new ResizeObserver(look)
    look()
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])
  return (
    <div className="draw " ref={box} style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg aria-label={label} height={HEIGHT} role="img" viewBox={`0 0 ${width} ${HEIGHT}`} width={width}>
          {draw(width)}
        </svg>
      )}
    </div>
  )
}

const Label = ({ x, y, anchor = 'start', strong, children }) => (
  <text className={strong ? 'strong' : ''} textAnchor={anchor} x={x} y={y}>
    {children}
  </text>
)

const NameAndValue = ({ name, say, strong, strongName = strong, width, y }) => (
  <>
    <Label strong={strongName} x="0" y={y}>
      {name}
    </Label>
    <Label anchor="end" strong={strong} x={width} y={y}>
      {say}
    </Label>
  </>
)

const ROUND = 5
const columnWithRoundTop = (x, y, width, height) => {
  if (height <= 0) {
    return ''
  }
  const r = Math.min(ROUND, width / 2, height)
  const right = x + width
  const foot = y + height
  return `M${x},${foot}V${y + r}Q${x},${y} ${x + r},${y}H${right - r}Q${right},${y} ${right},${y + r}V${foot}Z`
}

const NAME_WIDTH = 26 // of a name with at most 4 letters
const LONG_NAME = 2.4 // so much wider is a longer one
const MANY_COLUMNS = 8

const Columns = ({ cols, most }) => {
  const head = 20
  const foot = HEIGHT - 20
  const highest = most || Math.max(...cols.map(col => col.value), 1)
  const best = cols.filter(col => col.on).reduce((a, b) => (a && a.value >= b.value ? a : b), null)
  const draw = width => {
    const slot = width / cols.length
    const bar = Math.min(28, slot - Math.max(3, slot * 0.22))
    const nameEach = Math.ceil((NAME_WIDTH / slot) * (cols[0].name.length > 4 ? LONG_NAME : 1))
    return cols.map((col, n) => {
      const least = col.value > 0 ? 3 : 0
      const height = Math.max(least, (col.value / highest) * (foot - head))
      const left = n * slot
      const middle = left + slot / 2
      return (
        <g className={col.on ? 'on' : 'off'} key={n} style={{ '--n': n }}>
          <title>{`${nameOf(col)}: ${col.say}`}</title>
          <rect className="touch" height={HEIGHT} width={slot} x={left} y="0" />
          <path className="grow" d={columnWithRoundTop(left + (slot - bar) / 2, foot - height, bar, height)} />
          {(cols.length < MANY_COLUMNS || col === best) && (
            <Label anchor="middle" strong={col.on} x={middle} y={foot - height - 6}>
              {col.say}
            </Label>
          )}
          {n % nameEach === 0 && (
            <Label anchor="middle" x={middle} y={HEIGHT - 4}>
              {col.name}
            </Label>
          )}
        </g>
      )
    })
  }
  return <FullWidthPicture draw={draw} label={allWords(cols)} />
}

const DOT = 14 // the space of one dot

// One dot for each time: full when it was done.
const Dots = ({ rows }) => {
  const draw = width => {
    const inLine = Math.max(6, Math.floor((width - 4) / DOT))
    const heightOf = row => 30 + Math.ceil(row.dots.length / inLine) * DOT + 10
    return rows.map((row, n) => {
      const top = rows.slice(0, n).reduce((sum, before) => sum + heightOf(before), 0)
      return (
        <g className={row.on ? 'on' : 'off tint'} key={row.name}>
          <NameAndValue name={row.name} say={row.say} strong={row.on} strongName width={width} y={top + 14} />
          {row.dots.map((isDone, i) => (
            <circle
              className={isDone ? 'pop full' : 'pop'}
              cx={6 + (i % inLine) * DOT}
              cy={top + 31 + Math.floor(i / inLine) * DOT}
              key={i}
              r="5"
              style={{ '--n': i / 2 }}
            />
          ))}
        </g>
      )
    })
  }
  return <FullWidthPicture draw={draw} label={allWords(rows)} />
}

const barClass = ({ color, on }) => {
  const quiet = color ? 'off tint' : 'off'
  return `${color ? `c-${color}` : ''} ${on ? 'on' : quiet}`
}

// Two or three amounts on one line each. `dots`: the single cases of the amount that the sentence is about.
const Bars = ({ rows, dots, of = 'task' }) => {
  const most = Math.max(1, ...rows.map(row => row.value), ...(dots || []))
  const step = HEIGHT / rows.length
  const draw = width => {
    const lengthOf = value => (value / most) * width
    const hasSpaceForWords = dots && lengthOf(Math.min(...dots)) > 150
    return rows.map((row, n) => {
      const top = n * step + (rows.length === 2 ? 14 : 6)
      const name = row.name.length > 34 ? `${row.name.slice(0, 32)}…` : row.name
      return (
        <g className={barClass(row)} key={row.name}>
          <NameAndValue name={name} say={row.say} strong={row.on} width={width} y={top + 9} />
          <rect className="slide" height="12" rx="6" width={Math.max(6, lengthOf(row.value))} x="0" y={top + 17} />
          {row.on &&
            dots?.map((value, i) => (
              <circle
                className="each"
                cx={Math.min(width - 3, Math.max(3, lengthOf(value)))}
                cy={top + 38}
                key={i}
                r="2.6"
              />
            ))}
          {row.on && hasSpaceForWords && (
            <Label x="0" y={top + 42}>
              One dot is one {of}
            </Label>
          )}
        </g>
      )
    })
  }
  return <FullWidthPicture draw={draw} label={allWords(rows)} />
}

// Cases with the same value do not lie on each other: five small steps up and down.
const shake = n => (((n * 7) % 5) - 2) * 2.6

const Strip = ({ rows, zero }) => {
  const values = rows.flatMap(row => row.values)
  const low = Math.min(0, ...values)
  const high = Math.max(...values, 1)
  const step = HEIGHT / Math.max(rows.length, 1.6)
  const draw = width => {
    const xOf = value => 6 + ((value - low) / (high - low)) * (width - 12)
    return (
      <>
        {zero && (
          <g>
            <path className="hair" d={`M${xOf(0)},26V112`} />
            <Label anchor={xOf(0) > 24 ? 'middle' : 'start'} x={xOf(0)} y="128">
              {zero}
            </Label>
          </g>
        )}
        {rows.map((row, n) => {
          const top = n * step + (zero ? 14 : 0)
          return (
            <g className={row.on ? 'on' : 'off'} key={row.name}>
              <NameAndValue name={row.name} say={row.say} strong={row.on} width={width} y={top + 14} />
              {row.values.map((value, i) => (
                <circle className="case" cx={xOf(value)} cy={top + 34 + shake(i)} key={i} r="4" />
              ))}
              <rect className="mark" height="26" rx="2" width="4" x={xOf(row.typical) - 2} y={top + 21} />
            </g>
          )
        })}
      </>
    )
  }
  return <FullWidthPicture draw={draw} label={allWords(rows)} />
}

const jumpPath = (from, to, ground) => {
  const long = to - from
  const height = Math.min(78, 22 + long * 0.42)
  const foot = ground - 7
  const top = ground - height - 8
  return `M${from},${foot}C${from + long * 0.15},${top} ${to - long * 0.15},${top} ${to},${foot}`
}

const Jumps = ({ days, today }) => {
  const [first] = days
  const last = days.at(-1)
  const long = Math.max(1, daysBetween(first, last > today ? last : today))
  const ground = 98
  const draw = width => {
    const xOf = day => 14 + (daysBetween(first, day) / long) * (width - 28)
    return (
      <g className="on">
        <path className="hair" d={`M6,${ground}H${width - 6}`} />
        {days.slice(1).map((day, n) => (
          <path
            className="jump"
            d={jumpPath(xOf(days[n]), xOf(day), ground)}
            key={n}
            pathLength="1"
            style={{ '--n': n * 3 }}
          />
        ))}
        {days.map((day, n) => {
          const isHere = n === days.length - 1
          return <circle className={isHere ? 'here' : 'was'} cx={xOf(day)} cy={ground} key={n} r={isHere ? 7 : 4.5} />
        })}
        <Label x="4" y="126">
          {dayMonth(first)}
        </Label>
        <Label anchor="end" strong x={width - 4} y="126">
          {dayMonth(last)}
        </Label>
      </g>
    )
  }
  return <FullWidthPicture draw={draw} label={`It stood on ${days.map(dayMonth).join(', then on ')}`} />
}
