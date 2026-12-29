import { useEffect, useMemo, useRef } from 'react'
import { useApp } from '../app/context.js'
import { linesOfAgents } from '../boards/lines.js'
import { headAt, useDropOfPlace } from '../places/drop.js'
import { dayShort, timeText } from '../time.js'
import { makeDaysView } from './days-view.js'
import { eventsOf } from './events.js'
import { Rail } from './rail.jsx'
import { isInRows, VIEWS } from './views.js'

const useDaysView = ({ api, day, first, isSeen, settings, view }, latest) => {
  const box = useRef(null)
  const scroller = useRef(null)
  const root = useRef(null)
  const days = useRef(null)

  useEffect(() => {
    const parts = { box: box.current, scroller: scroller.current, root: root.current }
    days.current = makeDaysView(parts, latest)
    api.current = days.current.calendar
    return () => days.current.destroy()
  }, [])
  useEffect(() => {
    days.current.show(view, day, first, isSeen)
  }, [view, day, first, isSeen])
  useEffect(() => {
    days.current.setFirstDayOfWeek(settings)
  }, [settings.first_day])

  return { box, scroller, root, draw: events => days.current.draw(events) }
}

// The end of a run that goes on moves with the time of now.
const useLines = ({ data, ghosts, now, agentBoards }) => {
  const isRunning = !!agentBoards?.runs.some(run => !run.end)
  return useMemo(
    () => (data ? linesOfAgents(agentBoards, [...data.blocks, ...ghosts], now) : []),
    [agentBoards, data, ghosts, isRunning ? now : 0],
  )
}

// New blocks take the place of the old ones, and the focus would be lost with them.
const keepFocus = (root, draw) => {
  const { id, day } = document.activeElement?.closest('.fcbox [data-id], .fcbox [data-day]')?.dataset ?? {}
  draw()
  if (id || day) {
    const same = id ? `[data-id="${CSS.escape(id)}"]` : `[data-day="${day}"]`
    root.querySelector(same)?.focus({ preventScroll: true })
  }
}

// `first` and `last` are the days at the two sides of the page. `props` also has the handlers that the grid calls:
// onDay, onDays, onFirst, onHint, onLater, onMove, onNew, onOpen, onRange, onStep.
export function Grid(props) {
  const { data, first, ghosts, last, now, places, view } = props
  const app = useApp()
  const { settings } = app.start
  const hosts = useRef([])
  const lastRender = useRef(null)
  lastRender.current = { ...props, app }
  const latest = () => ({ ...lastRender.current, hosts: hosts.current })

  const lines = useLines(props)
  const { box, scroller, root, draw } = useDaysView({ ...props, settings }, latest)
  const hasHours = !isInRows(VIEWS[view])
  const today = now.slice(0, 10)
  const brush = app.arranging?.brush
  const heldClass = brush ? `holding c-${places[brush.place]?.color || 'gray'}` : ''
  const modeClass = app.arranging ? `arranging ${heldClass}` : ''
  const isTodayVisible = first <= today && today <= last

  useDropOfPlace(box, {
    below: headAt,
    onDrop: (place, day) => app.dropPlace(place, { first: day }),
    onHover: over => props.onHint(over && `${over.place.name}: ${dayShort(over.day)}`),
  })

  useEffect(() => {
    if (!data) {
      return
    }
    const found = eventsOf({
      data,
      ghosts,
      lines,
      places,
      picked: app.picked,
      arranging: app.arranging,
      showsPlaces: settings.show.places,
      narrow: app.narrow,
      hasHours,
    })
    hosts.current = found.hosts
    keepFocus(box.current, () => draw(found.events))
  }, [data, places, ghosts, lines, view, app.picked, app.arranging])

  return (
    <>
      <div className={`fcbox ${hasHours ? 'lanes' : 'rows'} ${modeClass}`} ref={box}>
        <div className="roll" ref={scroller}>
          <div className="track">
            {hasHours && <Rail now={isTodayVisible ? now : null} />}
            <div className="drawn" ref={root} />
          </div>
        </div>
      </div>
      {hasHours && data?.focus.length > 0 && <FocusTimes rounds={data.focus} />}
    </>
  )
}

// The lines of the focus time are a background, and that says nothing to a screen reader. So the same is here as a
// list.
const FocusTimes = ({ rounds }) => (
  <ul aria-label="Focus time" className="read">
    {rounds.map(round => (
      <li key={round.id}>
        {dayShort(round.start)}, {timeText(round.start)} to {timeText(round.end)}: {round.title}
      </li>
    ))}
  </ul>
)
