import { Calendar } from 'fullcalendar'
import { useEffect, useMemo, useRef } from 'react'
import { useApp } from '../app/context.js'
import { linesOfAgents } from '../boards/lines.js'
import { dayShort, timeText } from '../time.js'
import { dayHeads } from './day-heads.js'
import { eventsOf } from './events.js'
import { makeFit } from './fit.js'
import { firstDayOf, makeOptions } from './options.js'
import { isInRows, mostBeside, mostOfWholeDay, VIEWS } from './views.js'

// `hold.js` and the browser tests find the part that scrolls by this class.
const nameTheScroller = root => {
  const scrollers = [...root.querySelectorAll('div')].filter(node =>
    /auto|scroll/.test(getComputedStyle(node).overflowY),
  )
  scrollers.forEach(node => node.classList.add('roll'))
}

// The library measures new blocks one frame after it drew them. Until then the row of the whole days keeps its height, so
// the hours do not hop.
const rowOfWholeDays = root => root.querySelector('.roll')?.previousElementSibling?.previousElementSibling
const holdHeight = root => {
  const row = rowOfWholeDays(root)
  if (row) {
    row.style.minHeight = `${row.offsetHeight}px`
  }
}
const freeHeightAfterDrawing = root => {
  const free = () => rowOfWholeDays(root)?.style.removeProperty('min-height')
  requestAnimationFrame(() => requestAnimationFrame(free))
}

// A new function tells the calendar library that the days look different.
const paintDays = (calendar, heads) => {
  for (const [name, option] of Object.entries(heads)) {
    calendar.setOption(name, info => option(info))
  }
}

const limitToRoom = (calendar, root) => {
  const { type } = calendar.view
  const limits = {
    eventMaxStack: mostBeside(type, root.clientWidth),
    dayMaxEventRows: isInRows(type) || mostOfWholeDay(root.clientHeight),
  }
  for (const [name, most] of Object.entries(limits)) {
    if (calendar.getOption(name) !== most) {
      calendar.setOption(name, most)
    }
  }
}

const useCalendar = ({ api, day, settings, view }, latest) => {
  const box = useRef(null)
  const calendar = useRef(null)
  const heads = useRef(null)

  useEffect(() => {
    const root = box.current
    const fit = makeFit(root)
    heads.current = dayHeads(latest, root)
    calendar.current = new Calendar(
      root,
      makeOptions({ view, day, settings, latest, root, fitSoon: fit.soon, heads: heads.current }),
    )
    calendar.current.render()
    nameTheScroller(root)
    api.current = calendar.current

    const watch = new ResizeObserver(() => {
      limitToRoom(calendar.current, root)
      calendar.current.updateSize?.()
      fit.soon()
    })
    watch.observe(root)
    return () => {
      watch.disconnect()
      fit.cancel()
      calendar.current.destroy()
      calendar.current = null
    }
  }, [])

  useEffect(() => {
    if (calendar.current.view.type === VIEWS[view]) {
      holdHeight(box.current)
      calendar.current.gotoDate(day)
    } else {
      calendar.current.changeView(VIEWS[view], day)
      limitToRoom(calendar.current, box.current)
    }
  }, [view, day])
  useEffect(() => {
    calendar.current.setOption('firstDay', firstDayOf(settings))
  }, [settings.first_day])

  const show = events => {
    holdHeight(box.current)
    calendar.current.batchRendering(() => {
      calendar.current.removeAllEventSources()
      calendar.current.removeAllEvents()
      calendar.current.addEventSource(events)
      paintDays(calendar.current, heads.current)
    })
    freeHeightAfterDrawing(box.current)
  }
  return { box, show }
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

// `props` also has the handlers that the calendar library calls: onDay, onDays, onHint, onLater, onMove, onNew,
// onOpen, onRange.
export function Grid(props) {
  const { data, ghosts, places, view } = props
  const app = useApp()
  const { settings } = app.start
  const hosts = useRef([])
  const lastRender = useRef(null)
  lastRender.current = { ...props, app }
  const latest = () => ({ ...lastRender.current, hosts: hosts.current })

  const lines = useLines(props)
  const { box, show } = useCalendar({ ...props, settings }, latest)
  const hasHours = !isInRows(VIEWS[view])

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
      showsPlaces: settings.show.places,
      hasHours,
    })
    hosts.current = found.hosts
    keepFocus(box.current, () => show(found.events))
  }, [data, places, ghosts, lines, view, app.picked])

  return (
    <>
      <div className="fcbox" ref={box} />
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
