import { useEffect, useRef, useState } from 'react'
import { useApp } from '../app/context.js'
import { AgentsOf } from '../boards/cards.jsx'
import { cardsOfDay } from '../boards/lines.js'
import { nest } from '../inside.js'
import { placeClass } from '../places/place-of-day.js'
import { nameOfRun } from '../places/stay-words.js'
import { Coming } from '../special/coming.jsx'
import { addDays, compareText, dayLong, range } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Popover } from '../ui/window.jsx'
import { Row } from './row.jsx'

const FIRST_DAYS = 14
const MORE_DAYS = 28
const MOST_MORE_DAYS = 140

const isOn = (block, day) => (block.all_day ? block.start <= day && day < block.end : block.start.slice(0, 10) === day)

const inOrder = (a, b) => {
  const specialFirst = !!b.special - !!a.special
  const wholeDayFirst = b.all_day - a.all_day
  const earlyFirst = compareText(a.start, b.start)
  const longFirst = compareText(b.end, a.end)
  return specialFirst || wholeDayFirst || earlyFirst || longFirst
}

const blocksOf = (blocks, day) => blocks.filter(block => block.start && isOn(block, day)).sort(inOrder)

export function Agenda({ onRange }) {
  const { day, drawn: data, narrow, now, agentBoards } = useApp()
  const [moreDays, setMoreDays] = useState(0)
  const box = useRef(null)
  const today = now.slice(0, 10)
  const end = addDays(day, FIRST_DAYS + moreDays)

  useEffect(() => {
    onRange(day, end)
  }, [day, end])
  useEffect(() => {
    setMoreDays(0)
    box.current?.scrollTo(0, 0)
  }, [day])

  if (!data || data.start !== day) {
    return null
  }
  const loadedEnd = data.end < end ? data.end : end
  const days = range(day, loadedEnd)
    .map(date => ({ date, blocks: blocksOf(data.blocks, date) }))
    .filter(
      ({ date, blocks }) =>
        date === today || blocks.length || data.places[date] || cardsOfDay(agentBoards, date).length,
    )
  return (
    <div className="agenda" ref={box}>
      {narrow && day === today && <Coming most={3} />}
      {days.map(({ date, blocks }) => (
        <section aria-label={dayLong(date)} key={date}>
          <DayHead day={date} />
          {blocks.length ? <Rows blocks={blocks} day={date} /> : <p className="quiet none">Nothing planned</p>}
          <AgentsOf day={date} />
        </section>
      ))}
      {moreDays < MOST_MORE_DAYS && (
        <Button kind="line" onClick={() => setMoreDays(moreDays + MORE_DAYS)}>
          Four more weeks
        </Button>
      )}
    </div>
  )
}

export function DayList({ day, at }) {
  const { close, drawn: data, goDay, narrow } = useApp()
  const openDay = () => {
    close()
    goDay(day)
  }
  return (
    <Popover at={at} label={dayLong(day)} narrow={narrow} onClose={close}>
      <div className="card">
        <div className="in agenda">
          <section>
            <DayHead day={day} />
            <Rows blocks={blocksOf(data?.blocks || [], day)} day={day} />
            <AgentsOf day={day} />
          </section>
        </div>
        <footer>
          <span className="gap" />
          <Button kind="line" onClick={openDay}>
            Open this day
          </Button>
        </footer>
      </div>
    </Popover>
  )
}

const Rows = ({ blocks, day }) => {
  const { idsInside, idsInsideTheirTask } = nest(blocks)
  return (
    <ul>
      {blocks.map(block => (
        <Row
          block={block}
          day={day}
          isInside={idsInside.has(block.id)}
          isInsideItsTask={idsInsideTheirTask.has(block.id)}
          key={block.id}
        />
      ))}
    </ul>
  )
}

const nearName = (day, today) => {
  if (day === today) {
    return 'Today'
  }
  return day === addDays(today, 1) ? 'Tomorrow' : null
}

function DayHead({ day }) {
  const { drawn: data, newTask, now, places, setOpen, start, where } = useApp()
  const placesHere = data?.places[day]
  const placeWords = placesHere && nameOfRun(placesHere, places)
  const today = now.slice(0, 10)
  const near = nearName(day, today)
  const [weekday, number, month] = dayLong(day).split(' ')
  const changePlaces = event => setOpen({ is: 'places', days: [day], at: where(event.currentTarget) })
  return (
    <header className={start.settings.show.places ? placeClass(placesHere, places) : ''}>
      <button className="dh wide" onClick={changePlaces} type="button">
        <span className={`dn ${day === today ? 'today' : ''}`}>{number}</span>
        <b>{near || weekday}</b>
        {(near || number === '1') && <small>{near ? weekday : month}</small>}
        {placeWords && <span className="pn">{placeWords}</span>}
      </button>
      <Button
        icon="plus"
        label={`New task on ${dayLong(day)}`}
        onClick={event => newTask({ day }, event.currentTarget)}
      />
    </header>
  )
}
