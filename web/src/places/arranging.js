// "Places": the mode in which you say where you will be. You take a place and sweep over days or hours. Or you sweep
// first, and then touch a place.
//   brush   {place} that you hold. `place` is null for "no place"
//   span    {first, last, hours} that waits for its place. Without `last` it waits for the last day too
//   chosen  {stay} or {days}: its card is open
import { useMemo, useRef, useState } from 'react'
import { post, put } from '../door.js'
import { clockOf, minuteOf, MINUTES_OF_A_DAY } from '../time.js'
import {
  alwaysText,
  DAY_ENDS,
  daysText,
  EACH_DAY,
  hoursText,
  nameOfPlace,
  nameOfRun,
  nameOfStay,
  weekdaysIn,
} from './stay-words.js'
import { alwaysOnDays } from './weeks.js'

const NOTHING = { brush: null, span: null, chosen: null }
export const USUAL_MINUTES = 4 * 60
export const isByFinger = () => matchMedia('(pointer: coarse)').matches

const inOrder = (a, b) => (a < b ? [a, b] : [b, a])

const wordsOf = ({ first, last, hours }) => `${daysText(first, last)}${hours ? `, ${hoursText(hours)}` : ''}`

/** A place that you drop on an hour is there for so many minutes, but not over midnight. */
export const hoursFrom = (time, minutes = USUAL_MINUTES) => {
  const end = minuteOf(time) + minutes
  return [time.slice(-5), end < MINUTES_OF_A_DAY ? clockOf(end) : DAY_ENDS]
}

const actionsOf = ({ act, latest, state, setState, stop }) => {
  const { brush, span, chosen } = state
  const show = next => setState({ ...NOTHING, ...next })

  const beAt = async (place, { first, last = first, hours = null, weekdays = null }, name) => {
    const words = `${name || nameOfPlace(latest.current.places, place)}: ${wordsOf({ first, last, hours })}`
    const answer = await act(() => put('/places', { place, first, last, hours, weekdays }), words)
    if (answer) {
      show({ chosen: answer.stay ? { stay: answer.stay.id } : { days: [first] } })
    }
    return answer
  }
  /** In each week from the first day on: the normal week says it then. */
  const beAlwaysAt = (place, { first, hours, weekdays }, name) => {
    const words = nameOfStay({ place, hours }, { ...latest.current.places, ...(name && { [place]: { name } }) })
    return act(
      () => put('/places', { place, first, hours, weekdays, always: true }),
      answer => alwaysText({ name: words, weekdays: weekdays || EACH_DAY, first }, answer.instead_of),
    )
  }
  const makeAlways = stay =>
    act(
      () => post(`/stay/${stay.id}/always`),
      answer =>
        alwaysText(
          { name: nameOfStay(stay, latest.current.places), weekdays: weekdaysIn(stay), first: stay.first },
          answer.instead_of,
        ),
    ).then(answer => answer && show({}))
  const makeDaysAlways = (days, parts, name) =>
    act(...alwaysOnDays({ days, parts, name })).then(answer => answer && show({}))
  const chooseDay = (day, info = latest.current.data?.places?.[day]) => {
    const isOfAStay = info?.stay && !info.own
    show({ chosen: isOfAStay ? { stay: info.stay } : { days: [day] } })
  }
  const sweep = next => (brush ? beAt(brush.place, next) : show({ span: next }))
  const tapWithPlace = day => {
    const waitsForLast = span && !span.last
    if (waitsForLast || !isByFinger()) {
      const [first, last] = inOrder(waitsForLast ? span.first : day, day)
      beAt(brush.place, { first, last })
    } else {
      setState({ ...state, span: { first: day } })
    }
  }

  return {
    ...state,
    stop,
    show,
    beAt,
    beAlwaysAt,
    makeAlways,
    makeDaysAlways,
    sweep,
    chooseDay,
    take: place => {
      const isPutBack = brush && brush.place === place
      if (span?.last) {
        beAt(place, span)
      } else {
        show({ brush: isPutBack ? null : { place } })
      }
    },
    setSpan: next => setState({ ...state, span: next }),
    /** A click or a tap on a day. `time`: on this hour of the day. */
    tap: (day, { time = null, info } = {}) => {
      if (!brush) {
        chooseDay(day, info)
      } else if (time) {
        beAt(brush.place, { first: day, hours: hoursFrom(time) })
      } else {
        tapWithPlace(day)
      }
    },
    sweepDays: days => sweep({ first: days[0], last: days.at(-1), hours: null }),
    /** Pull a bar or its edge. Days that differ alone become one stay with this. */
    moveBar: ({ stay, run }, first, last) => {
      const { places } = latest.current
      const name = stay ? nameOfStay(stay, places) : nameOfRun(run, places)
      const week = EACH_DAY.map(() => run?.parts)
      const change = stay ? { id: stay.id, first, last } : { first, last, week, clear: run.days }
      return act(() => put('/stay', change), `${name}: ${daysText(first, last)}`).then(answer => {
        if (answer) {
          show({ chosen: { stay: answer.stay.id } })
        }
        return answer
      })
    },
    /** Other places or hours, only on these days. */
    changeDays: async (days, parts) => {
      const words = `${daysText(days[0], days.at(-1))}: ${nameOfRun({ parts }, latest.current.places)}`
      const answer = await act(() => put('/places', { days, parts }), words)
      if (answer) {
        show({ chosen: { days } })
      }
      return answer
    },
    remove: (stay, message) => {
      show({})
      return act(() => post(`/stay/${stay.id}/remove`), message)
    },
    stepBack: () => (brush || span || chosen ? show({}) : stop()),
  }
}

export const useArranging = ({ act, data, places, view, setView, setTab, setOpen, setPicked }) => {
  const [isOn, setOn] = useState(false)
  const [state, setState] = useState(NOTHING)
  const latest = useRef(null)
  latest.current = { data, places }
  const stop = () => {
    setOn(false)
    setState(NOTHING)
  }
  const arrange = (first = {}) => {
    setOpen(null)
    setPicked(new Map())
    setTab('calendar')
    if (view === 'agenda') {
      setView('month')
    }
    setState({ ...NOTHING, ...first })
    setOn(true)
  }
  const actions = useMemo(() => actionsOf({ act, latest, state, setState, stop }), [state])
  /** A place from the panel at the side, on a day or an hour. */
  const dropPlace = (place, span) => {
    arrange()
    return actions.beAt(place, span)
  }
  return { arrange, arranging: isOn ? actions : null, dropPlace }
}
