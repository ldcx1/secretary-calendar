// The calendar library inside its scroller, with the strip of days (strip.js) and the sizes that the style needs.
import { Calendar } from 'fullcalendar'
import { minuteOf, MINUTES_OF_A_DAY } from '../time.js'
import { placeOf } from '../ui/box.js'
import { dayHeads } from './day-heads.js'
import { scrollAtTheEdge } from './edge-scroll.js'
import { makeFit } from './fit.js'
import { dayOf, laneOf } from './lanes.js'
import { firstDayOf, makeOptions } from './options.js'
import { makeStrip } from './strip.js'
import { isInRows, LANES, mostBeside, mostOfWholeDay, VIEWS } from './views.js'
import { fitWholeDays, hideOthers } from './visible-days.js'
import { followWheel } from './wheel.js'

const HALF_HOURS = 48
const LEAST_HEIGHT = 28 // pixels, of half an hour
const HALF_AN_HOUR = 30
const SIDE_EDGE = 24 // pixels

const heightOf = element => (element ? placeOf(element).height : 0)

// At night the line of now is above the start of your day.
const firstPart = ({ app, now }) => {
  const start = Math.min(minuteOf(app.start.settings.day_start), minuteOf(now)) - HALF_AN_HOUR
  return Math.max(0, start) / MINUTES_OF_A_DAY
}

const setChanged = (calendar, options) => {
  for (const [name, value] of Object.entries(options)) {
    if (calendar.getOption(name) !== value) {
      calendar.setOption(name, value)
    }
  }
}

// A new function tells the calendar library that the days look different.
const paintDays = (calendar, heads) => {
  for (const [name, option] of Object.entries(heads)) {
    calendar.setOption(name, info => option(info))
  }
}

export const makeDaysView = ({ box, scroller, root }, latest) => {
  const { app, day, first, view: firstView } = latest()
  const { settings } = app.start
  const fit = makeFit(root)
  const heads = dayHeads(latest, box)
  let view = firstView
  let isBegun = false
  let hoursTop = null // Where the hours stand. It counts again after a month, which has no hours.
  let isScrolled = false // to other days, since the last fit
  let isHidden = false // Some browsers forget how far a hidden page is scrolled.
  let frame = 0
  const hasLanes = () => view in LANES

  const calendar = new Calendar(
    root,
    makeOptions({ view, day: hasLanes() ? first : day, settings, latest, box, fitSoon: fit.soon, heads }),
  )

  // After a scroll to the side the hours stay where they are, and the room above them grows over them.
  const fitVisibleDays = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      hideOthers(box, scroller)
      const higher = fitWholeDays(box, scroller)
      if (higher === undefined) {
        fitVisibleDays()
        return
      }
      if (isScrolled) {
        scroller.scrollTop += higher
      }
      isScrolled = false
    })
  }
  const strip = makeStrip({
    box,
    scroller,
    drawFrom: lane => {
      if (calendar.view.type === VIEWS[view]) {
        calendar.gotoDate(dayOf(lane, view))
      } else {
        calendar.changeView(VIEWS[view], dayOf(lane, view))
      }
      fitVisibleDays()
    },
    isPulling: () => edge.isPulling(),
    onFirst: lane => {
      hideOthers(box, scroller)
      latest().onFirst(dayOf(lane, view))
    },
    onRest: () => {
      isScrolled = true
      fitVisibleDays()
    },
  })
  const wheel = followWheel(scroller, {
    isOn: hasLanes,
    onStart: strip.takeOver,
    onStep: direction => latest().onStep(direction),
  })
  const hoursBox = () => {
    const corner = placeOf(box.querySelector('.corner'))
    const { right, bottom } = placeOf(scroller)
    const covered = parseFloat(getComputedStyle(scroller.firstElementChild).paddingBottom)
    const sideEdge = Math.min(SIDE_EDGE, strip.width() / 3)
    return { left: corner.right, right, top: corner.bottom, bottom: bottom - covered, sideEdge }
  }
  const edge = scrollAtTheEdge({ box, scroller, hoursBox, onNextDay: strip.stepWhilePulling })

  // The hours are as high as the page, or as high as they need it.
  const measureHours = () => {
    const head = heightOf(root.querySelector('.heads'))
    const above = head + heightOf(root.querySelector('.below > [role=row]'))
    const { firstElementChild: track, clientHeight } = scroller
    const room = clientHeight - above - parseFloat(getComputedStyle(track).paddingBottom)
    const halfHour = Math.max(LEAST_HEIGHT, Math.floor(room / HALF_HOURS))
    setChanged(calendar, { slotMinHeight: halfHour })
    const hours = halfHour * HALF_HOURS
    const bar = scroller.offsetHeight - clientHeight
    for (const [name, height] of Object.entries({ head, above, hours, bar })) {
      box.style.setProperty(`--${name}`, `${height}px`)
    }
    return hours
  }
  const measure = () => {
    if (!scroller.clientWidth) {
      isHidden = true
      return
    }
    setChanged(calendar, {
      dayMaxEventRows: isInRows(VIEWS[view]) || mostOfWholeDay(scroller.clientHeight, latest().app),
    })
    if (hasLanes()) {
      strip.measure(isHidden)
      setChanged(calendar, { eventMaxStack: mostBeside(strip.width()) })
      measureHours()
      if (isHidden && hoursTop !== null) {
        scroller.scrollTop = hoursTop
      }
    }
    isHidden = false
    fit.soon()
  }

  const showLanes = nextFirst => {
    strip.begin(LANES[view], laneOf(nextFirst, view))
    const hours = measureHours()
    scroller.scrollTop = hoursTop ?? hours * firstPart(latest())
  }

  const keepHoursTop = () => {
    if (hasLanes()) {
      hoursTop = scroller.scrollTop
    }
  }

  calendar.render()
  scroller.addEventListener('scroll', keepHoursTop, { passive: true })
  const watch = new ResizeObserver(measure)
  watch.observe(scroller)
  watch.observe(root)

  return {
    calendar,
    /** Go to these days. `nextFirst` is the first one that you see, when the view has hours. */
    show(nextView, nextDay, nextFirst, isSeen) {
      const isOther = nextView !== view || !isBegun
      view = nextView
      isBegun = true
      if (!hasLanes()) {
        strip.stop()
        calendar.changeView(VIEWS[view], nextDay)
        measure()
      } else if (isOther) {
        showLanes(nextFirst)
      } else if (!isSeen) {
        strip.goTo(laneOf(nextFirst, view))
      }
    },
    draw(events) {
      calendar.batchRendering(() => {
        calendar.removeAllEventSources()
        calendar.removeAllEvents()
        calendar.addEventSource(events)
        paintDays(calendar, heads)
      })
      fitVisibleDays()
    },
    setFirstDayOfWeek: next => calendar.setOption('firstDay', firstDayOf(next)),
    destroy() {
      watch.disconnect()
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', keepHoursTop)
      fit.cancel()
      strip.destroy()
      wheel.destroy()
      edge.destroy()
      calendar.destroy()
    },
  }
}
