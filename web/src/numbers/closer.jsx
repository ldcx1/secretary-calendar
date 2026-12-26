import { useEffect, useMemo, useState } from 'react'
import { door } from '../door.js'
import { Button, Choice } from '../ui/button.jsx'
import { useStored } from '../ui/stored.js'
import { Hours } from './hours.jsx'
import { sumBy } from './map.jsx'
import { Weeks } from './weeks.jsx'
import { MEASURES } from './words.js'
import { Year } from './year.jsx'

const VIEWS = [
  ['hours', 'Hours'],
  ['time', 'Time'],
  ['year', 'Year'],
]
const SORTS = [
  ['list', 'Lists'],
  ['habit', 'Habits'],
  ['place', 'Places'],
]
const MOST_GROUPS = 8

// The server sends [weekday, hour, group, focus, tasks, habits] and [day, group, focus, tasks, habits].
// `at` is the place in the map: "0-9" for Monday at 9, or the day.
const cellsOf = (data, view, measure) => {
  const n = MEASURES.findIndex(([key]) => key === measure)
  if (view === 'year') {
    return data.year.map(([day, group, ...amounts]) => ({ at: day, group, amount: amounts[n] }))
  }
  return data.hours.map(([weekday, hour, group, ...amounts]) => ({
    at: `${weekday}-${hour}`,
    group,
    amount: amounts[n],
  }))
}

const largestGroups = cells => {
  const sums = sumBy(
    cells.filter(cell => cell.amount),
    'group',
  )
  const largestFirst = Object.keys(sums).sort((a, b) => sums[b] - sums[a])
  return largestFirst.slice(0, MOST_GROUPS)
}

// Another part of the page opens a map with this event.
const useView = () => {
  const [view, setView] = useStored(door.storage, 'numbers-view', 'hours')
  useEffect(() => {
    const change = e => setView(e.detail)
    addEventListener('calendar-numbers', change)
    return () => removeEventListener('calendar-numbers', change)
  }, [])
  return [view, setView]
}

export function Closer({ data, behind }) {
  const [view, setView] = useView()
  const [measure, setMeasure] = useState('focus')
  const [sort, setSort] = useState('list')
  const [chosen, setChosen] = useState(null)
  const [table, setTable] = useState(false)
  const cells = useMemo(() => cellsOf(data, view, measure), [data, view, measure])
  const groups = useMemo(() => largestGroups(cells), [cells])
  const only = groups.includes(chosen) ? chosen : null
  const map = { data, behind, table, measure, only, cells: only ? cells.filter(cell => cell.group === only) : cells }
  const changeView = next => {
    setView(next)
    setTable(false)
  }
  const changeMeasure = next => {
    setMeasure(next)
    setChosen(null)
  }
  return (
    <section aria-label="Look closer" className={`closer ${only ? `c-${data.groups[only].color}` : 'c-own'}`}>
      <header>
        <h3>Look closer</h3>
        <Choice label="Which map" onChange={changeView} options={VIEWS} value={view} />
        <span className="gap" />
        {view === 'time' ? (
          <Choice label="By" onChange={setSort} options={SORTS} quiet value={sort} />
        ) : (
          <Choice label="What" onChange={changeMeasure} options={MEASURES} quiet value={measure} />
        )}
        <Button aria-pressed={table} icon="list" label="As a table" onClick={() => setTable(!table)} />
      </header>
      {view !== 'time' && groups.length > 1 && (
        <OnlyOne groups={groups.map(key => ({ key, ...data.groups[key] }))} onChange={setChosen} only={only} />
      )}
      {view === 'hours' && <Hours {...map} />}
      {view === 'time' && <Weeks behind={behind} data={data} sort={sort} table={table} />}
      {view === 'year' && <Year {...map} />}
    </section>
  )
}

const OnlyOne = ({ groups, only, onChange }) => (
  <div className="only">
    <button aria-pressed={!only} className="chip" onClick={() => onChange(null)} type="button">
      All
    </button>
    {groups.map(({ key, name, color }) => (
      <button
        aria-pressed={only === key}
        className={`chip c-${color}`}
        key={key}
        onClick={() => onChange(only === key ? null : key)}
        type="button"
      >
        <i className="dot" />
        {name}
      </button>
    ))}
  </div>
)
