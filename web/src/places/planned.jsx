import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get } from '../door.js'
import { compareText } from '../time.js'
import { colorOfRun, daysText, nameOfRun, nameOfStay, runsOfDays, weekdaysText } from './stay-words.js'

const FEW_DAYS = 12

const rowsOf = ({ stays, days }, places) => {
  const ofStays = stays.map(stay => ({
    key: stay.id,
    first: stay.first,
    last: stay.last,
    name: nameOfStay(stay, places),
    more: weekdaysText(stay),
    color: places[stay.place]?.color,
    chosen: { stay: stay.id },
  }))
  const ofDays = runsOfDays(days).map(run => ({
    key: run.days[0],
    first: run.days[0],
    last: run.days.at(-1),
    name: nameOfRun(run, places),
    color: colorOfRun(run, places),
    chosen: { days: run.days },
  }))
  return [...ofStays, ...ofDays].sort((a, b) => compareText(a.first, b.first))
}

/** All that differs from the normal week, from today on. */
export function Planned() {
  const { arranging, places, setDay, setOpen } = useApp()
  const answer = useAnswer(() => get('/places'))
  if (!answer) {
    return null
  }
  const rows = rowsOf(answer, places)
  const go = ({ first, chosen }) => {
    setDay(first)
    arranging.show({ chosen })
  }
  return (
    <section className="planned">
      <h3>Planned</h3>
      {!rows.length && <p className="quiet">Each week is as your normal week.</p>}
      {rows.length > 0 && (
        <ul>
          {rows.slice(0, FEW_DAYS).map(row => (
            <li key={row.key}>
              <button className={`c-${row.color || 'gray'}`} onClick={() => go(row)} type="button">
                <i className="swatch" />
                <span>
                  {row.name}
                  <small>
                    {daysText(row.first, row.last)}
                    {row.more && `, ${row.more}`}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="link" onClick={() => setOpen({ is: 'week' })} type="button">
        Normal week and the names of your places
      </button>
    </section>
  )
}
