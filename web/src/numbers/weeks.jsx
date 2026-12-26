import { useState } from 'react'
import { useApp } from '../app/context.js'
import { addDays, dayMonth } from '../time.js'
import { AsTable } from './map.jsx'
import { timeWords, weekWords } from './words.js'

const LEAST_TOWER = 60 // minutes: a week with little time does not look full
const percent = (part, all) => `${(part / all) * 100}%`

const groupsOf = ({ where, groups }, sort) => {
  const realTime = group => group.weeks.reduce((sum, { real }) => sum + real, 0)
  return Object.keys(where.sums)
    .filter(key => key.startsWith(sort))
    .map(key => ({
      key,
      ...groups[key],
      weeks: where.sums[key].map(([planned, real]) => ({ planned, real })),
    }))
    .filter(group => group.weeks.some(({ planned, real }) => planned || real))
    .sort((a, b) => realTime(b) - realTime(a))
}

const totalsOf = (groups, n) => ({
  planned: groups.reduce((sum, group) => sum + group.weeks[n].planned, 0),
  real: groups.reduce((sum, group) => sum + group.weeks[n].real, 0),
})

export function Weeks({ data, sort, behind, table }) {
  const mondays = data.where.weeks
  const [chosen, setChosen] = useState(mondays.length - 1)
  const groups = groupsOf(data, sort)
  if (!groups.length) {
    return <p className="quiet">Nothing with a time in the last 12 weeks.</p>
  }
  if (table) {
    return <WeeksTable groups={groups} mondays={mondays} />
  }
  const totals = mondays.map((_, n) => totalsOf(groups, n))
  return (
    <div className="time">
      <div className="weeks">
        <Towers chosen={chosen} groups={groups} mondays={mondays} onChoose={setChosen} totals={totals} />
        <p className="scale">
          <span className="keys-of">
            <i className="full" />
            real
            <i className="line" />
            planned
          </span>
        </p>
      </div>
      <OneWeek
        behind={behind}
        groups={groups}
        isThisWeek={chosen === mondays.length - 1}
        monday={mondays[chosen]}
        n={chosen}
        total={totals[chosen]}
      />
    </div>
  )
}

const TableCell = ({ planned, real }) =>
  planned || real ? (
    <>
      {timeWords(real)}
      <small> of {timeWords(planned)}</small>
    </>
  ) : (
    '·'
  )

const WeeksTable = ({ mondays, groups }) => (
  <AsTable
    caption="Real and planned time of each week"
    columns={groups}
    corner="Week"
    rows={mondays.map((monday, n) => ({
      key: monday,
      name: dayMonth(monday),
      cells: groups.map(group => <TableCell {...group.weeks[n]} />),
    }))}
  />
)

function Towers({ mondays, groups, totals, chosen, onChoose }) {
  const { narrow } = useApp()
  const most = Math.max(LEAST_TOWER, ...totals.map(({ planned, real }) => Math.max(planned, real)))
  // On a phone there is space for each third name, and for the one of the chosen week.
  const hasName = n => {
    if (!narrow || n === chosen) {
      return true
    }
    return (mondays.length - 1 - n) % 3 === 0 && Math.abs(chosen - n) >= 2
  }
  return (
    <div aria-label="Weeks" className="stack" role="radiogroup">
      {mondays.map((monday, n) => {
        const { planned, real } = totals[n]
        return (
          <button
            aria-checked={chosen === n}
            aria-label={`${weekWords(monday)}: ${timeWords(real)} real, ${timeWords(planned)} planned`}
            className={chosen === n ? 'on' : ''}
            key={monday}
            onClick={() => onChoose(n)}
            role="radio"
            type="button"
          >
            <span className="tower">
              <i className="aim" style={{ bottom: percent(planned, most) }} />
              {groups
                .filter(group => group.weeks[n].real > 0)
                .map(({ key, color, weeks }) => (
                  <i className={`c-${color}`} key={key} style={{ height: percent(weeks[n].real, most) }} />
                ))}
            </span>
            <em>{hasName(n) ? `${+monday.slice(8)}/${+monday.slice(5, 7)}` : ''}</em>
          </button>
        )
      })}
    </div>
  )
}

function OneWeek({ groups, n, monday, total, isThisWeek, behind }) {
  const most = Math.max(1, ...groups.flatMap(({ weeks }) => [weeks[n].planned, weeks[n].real]))
  const used = groups.filter(({ weeks }) => weeks[n].planned || weeks[n].real)
  const open = ({ key, name, weeks }) =>
    behind(`${name}, ${weekWords(monday)}`, {
      measure: weeks[n].real ? 'real' : 'planned',
      from: monday,
      to: addDays(monday, 7),
      of: key,
    })
  return (
    <div className="split">
      <p className="readout">
        <b>{timeWords(total.real)}</b>
        <span>
          {isThisWeek ? 'this week so far' : weekWords(monday)}, {timeWords(total.planned)} planned
        </span>
      </p>
      <ul>
        {used.map(group => (
          <li className={`c-${group.color}`} key={group.key}>
            <button onClick={() => open(group)} type="button">
              <span>{group.name}</span>
              <RealAndPlanned most={most} {...group.weeks[n]} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

const RealAndPlanned = ({ planned, real, most }) => (
  <>
    <em>
      {timeWords(real)}
      {planned !== real && <small> of {timeWords(planned)}</small>}
    </em>
    <i className="pair">
      <i style={{ width: percent(planned, most) }} />
      {real > 0 && <b style={{ width: percent(real, most) }} />}
    </i>
  </>
)
