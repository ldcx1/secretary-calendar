import { useRef } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get } from '../door.js'
import { followDays } from '../grid/pick-days.js'
import { isSwept } from '../grid/place-bars.js'
import { PlacesKey } from '../places/key.jsx'
import { useDropOfPlace } from '../places/drop.js'
import { placeClass, placeText } from '../places/place-of-day.js'
import { addDays, DAYS, dayShort, isWeekend, monthName, range, startOfWeek, weekday } from '../time.js'

export function Year() {
  const { arranging, day } = useApp()
  const box = useRef(null)
  const year = day.slice(0, 4)
  const data = useAnswer(() => get('/year', { year }), year)
  useDropOfPlace(box, { onDrop: (place, dayOfDrop) => arranging?.beAt(place, { first: dayOfDrop }) })
  if (!data || String(data.year) !== year) {
    return null
  }
  const sweep = event => {
    const first = event.target.closest('[data-date]')?.dataset.date
    if (arranging && first && event.pointerType === 'mouse' && !event.button) {
      event.preventDefault() // The browser would mark the text of the days.
      followDays(first, box.current, arranging.sweepDays)
    }
  }
  return (
    <div className={`year ${arranging ? 'arranging' : ''}`} onPointerDown={sweep} ref={box}>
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
  const firstOfAll = startOfWeek(firstDay, first_day)
  const days = range(firstOfAll, firstOfNextMonth(firstDay))
  return (
    <section>
      <button className="month" onClick={openMonth} type="button">
        {monthName(firstDay)}
      </button>
      <div className="mini">
        <span aria-hidden="true" className="names">
          {range(firstOfAll, addDays(firstOfAll, 7)).map(day => (
            <i className={isWeekend(day) ? 'weekend' : ''} key={day}>
              {DAYS[weekday(day)][0]}
            </i>
          ))}
        </span>
        {days.map(day => (day < firstDay ? <i key={day} /> : <SmallDay data={data} day={day} key={day} />))}
      </div>
    </section>
  )
}

const isIn = (stay, day) => !!stay && stay.first <= day && day <= stay.last

/** In the mode "Places": what differs from the normal week is clear, and the rest steps back. */
const modeClass = ({ chosen, span }, { stays, places }, day) => {
  const isChosen =
    isIn(
      stays.find(({ id }) => id === chosen?.stay),
      day,
    ) || chosen?.days?.includes(day)
  const differs = places[day]?.own || places[day]?.stay
  return `${isChosen || isSwept(span, day) ? 'picked' : ''} ${differs ? '' : 'usual'}`
}

function SmallDay({ data, day }) {
  const { arranging, goDay, places, start } = useApp()
  const placesHere = data.places[day]
  const count = data.count[day] || 0
  const placeWords = placesHere ? `, ${placeText(placesHere, places)}` : ''
  const color = arranging || start.settings.show.places ? placeClass(placesHere, places) : ''
  return (
    <button
      aria-label={`${dayShort(day)}: ${count} ${count === 1 ? 'thing' : 'things'}${placeWords}`}
      className={`${color} ${day === data.today ? 'today' : ''} ${arranging ? modeClass(arranging, data, day) : ''}`}
      data-date={day}
      onClick={() => (arranging ? arranging.tap(day, { info: placesHere }) : goDay(day))}
      title={`${dayShort(day)}: ${count}${placeWords}`}
      type="button"
    >
      {Number(day.slice(8))}
    </button>
  )
}
