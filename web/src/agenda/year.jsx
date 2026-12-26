import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get } from '../door.js'
import { PlacesKey } from '../places/key.jsx'
import { placeClass, placeText } from '../places/place-of-day.js'
import { DAYS, dayShort, monthName, range, startOfWeek } from '../time.js'

export function Year() {
  const { day } = useApp()
  const year = day.slice(0, 4)
  const data = useAnswer(() => get('/year', { year }), year)
  if (!data || String(data.year) !== year) {
    return null
  }
  return (
    <div className="year">
      {MONTHS.map(month => (
        <Month data={data} firstDay={`${year}-${month}-01`} key={month} />
      ))}
      <PlacesKey infoByDay={data.places} />
    </div>
  )
}

const MONTHS = [...Array(12)].map((_, index) => String(index + 1).padStart(2, '0'))
const firstOfNextMonth = day => {
  const [year, month] = day.split('-').map(Number)
  return month === 12 ? `${year + 1}-01-01` : `${year}-${MONTHS[month]}-01`
}

function Month({ data, firstDay }) {
  const { setDay, setView, start } = useApp()
  const { first_day } = start.settings
  const openMonth = () => {
    setDay(firstDay)
    setView('month')
  }
  const days = range(startOfWeek(firstDay, first_day), firstOfNextMonth(firstDay))
  const letters = [...DAYS.slice(first_day), ...DAYS.slice(0, first_day)].map(name => name[0])
  return (
    <section>
      <button className="month" onClick={openMonth} type="button">
        {monthName(firstDay)}
      </button>
      <div className="mini">
        <span aria-hidden="true" className="names">
          {letters.map((letter, index) => (
            <i key={index}>{letter}</i>
          ))}
        </span>
        {days.map(day => (day < firstDay ? <i key={day} /> : <SmallDay data={data} day={day} key={day} />))}
      </div>
    </section>
  )
}

function SmallDay({ data, day }) {
  const { goDay, places, start } = useApp()
  const placesHere = data.places[day]
  const count = data.count[day] || 0
  const placeWords = placesHere ? `, ${placeText(placesHere, places)}` : ''
  const color = start.settings.show.places ? placeClass(placesHere, places) : ''
  return (
    <button
      aria-label={`${dayShort(day)}: ${count} ${count === 1 ? 'thing' : 'things'}${placeWords}`}
      className={`${color} ${day === data.today ? 'today' : ''}`}
      onClick={() => goDay(day)}
      title={`${dayShort(day)}: ${count}${placeWords}`}
      type="button"
    >
      {Number(day.slice(8))}
    </button>
  )
}
