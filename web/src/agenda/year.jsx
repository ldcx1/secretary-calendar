import { useRef, useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get } from '../door.js'
import { followDays } from '../grid/pick-days.js'
import { isSwept } from '../grid/place-bars.js'
import { PlacesKey } from '../places/key.jsx'
import { useDropOfPlace } from '../places/drop.js'
import { placeClass, placeText } from '../places/place-of-day.js'
import { daysText } from '../places/stay-words.js'
import { addDays, addMonths, DAYS, dayShort, isWeekend, monthName, range, startOfWeek, weekday } from '../time.js'

export function Year() {
  const { arranging, first } = useApp()
  const box = useRef(null)
  const [hint, setHint] = useState(null)
  const [year, month] = first.split('-')
  const data = useAnswer(() => get('/year', { year, month: +month }), first)
  useDropOfPlace(box, {
    onDrop: (place, dayOfDrop) => arranging?.beAt(place, { first: dayOfDrop }),
    onHover: over => setHint(over && `${over.place.name}: ${daysText(over.day, over.day)}`),
  })
  if (data?.first !== first) {
    return null
  }
  const sweep = event => {
    const day = event.target.closest('[data-date]')?.dataset.date
    if (arranging && day && event.pointerType === 'mouse' && !event.button) {
      event.preventDefault() // The browser would mark the text of the days.
      const onMove = days => setHint(days.length ? daysText(days[0], days.at(-1)) : null)
      followDays(day, box.current, { onEnd: arranging.sweepDays, onMove })
    }
  }
  return (
    <>
      <div className={`year ${arranging ? 'arranging' : ''}`} onPointerDown={sweep} ref={box}>
        {MONTHS.map((_, number) => addMonths(first, number)).map(firstDay => (
          <Month data={data} firstDay={firstDay} key={firstDay} withYear={!first.endsWith('-01-01')} />
        ))}
        <PlacesKey infoByDay={data.places} withLetters={false} />
      </div>
      {hint && (
        <p aria-live="polite" className="hint">
          {hint}
        </p>
      )}
    </>
  )
}

const MONTHS = Array.from({ length: 12 })

function Month({ data, firstDay, withYear }) {
  const { setDay, setView, start } = useApp()
  const { first_day } = start.settings
  const openMonth = () => {
    setDay(firstDay)
    setView('month')
  }
  const firstOfAll = startOfWeek(firstDay, first_day)
  const days = range(firstOfAll, addMonths(firstDay, 1))
  return (
    <section>
      <button className="month" onClick={openMonth} type="button">
        {monthName(firstDay)}
        {withYear && ` ${firstDay.slice(0, 4)}`}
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

/** The days that are chosen in the mode "Places". */
const modeClass = ({ chosen, span }, { stays }, day) => {
  const isChosen =
    isIn(
      stays.find(({ id }) => id === chosen?.stay),
      day,
    ) || chosen?.days?.includes(day)
  return isChosen || isSwept(span, day) ? 'picked' : ''
}

/** What differs from the normal week is clear, and the rest steps back. */
const colorsOf = (info, places) => `${placeClass(info, places)} ${info?.own || info?.stay ? '' : 'usual'}`

function SmallDay({ data, day }) {
  const { arranging, goDay, places, start } = useApp()
  const placesHere = data.places[day]
  const count = data.count[day] || 0
  const placeWords = placesHere ? `, ${placeText(placesHere, places)}` : ''
  const isToday = day === data.today
  const hasColor = !isToday && (arranging || start.settings.show.places)
  const color = hasColor ? colorsOf(placesHere, places) : ''
  return (
    <button
      aria-label={`${dayShort(day)}: ${count} ${count === 1 ? 'thing' : 'things'}${placeWords}`}
      className={`${color} ${isToday ? 'today' : ''} ${arranging ? modeClass(arranging, data, day) : ''}`}
      data-date={day}
      onClick={() => (arranging ? arranging.tap(day, { info: placesHere }) : goDay(day))}
      title={`${dayShort(day)}: ${count}${placeWords}`}
      type="button"
    >
      {Number(day.slice(8))}
    </button>
  )
}
