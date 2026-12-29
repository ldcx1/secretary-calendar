// What the server says: "start" (the settings, lists, places and habits), "data" (the blocks of the days on the page)
// and the proposals.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { get } from '../door.js'
import { addDays, addMinutes } from '../time.js'
import { sayOtherZone, takeSettingsOfBrowser } from './first-start.js'

const MINUTE = 60_000 // milliseconds
const CLOCK_STEP = 20_000
const STEPS_TO_A_LOAD = 3
const LONGEST_WITHOUT_LOAD = 5 * MINUTE // Some words follow the clock and not a change: "late", "still to do".

const isTimeToLoad = () => Math.floor(Date.now() / CLOCK_STEP) % STEPS_TO_A_LOAD === 0
const isDragging = () => !!document.querySelector('.wd .moving')

export const isSameRange = (a, b) => a.from === b.from && a.to === b.to
const isInside = (part, whole) => whole.from <= part.from && part.to <= whole.to

// What the settings hide is only not drawn. It stays in "data", so an overlap with it still has a name.
const withoutHidden = (data, show) => {
  if (!data || !show) {
    return data
  }
  const isDrawn = block => {
    const isHiddenHabit = block.kind === 'habit' && !show.habits
    const isHiddenDone = block.state !== 'open' && block.kind !== 'layer' && !show.done
    return !isHiddenHabit && !isHiddenDone
  }
  return { ...data, blocks: data.blocks.filter(isDrawn), focus: show.focus ? data.focus : [] }
}

const byId = rows => Object.fromEntries(rows.map(row => [row.id, row]))

const withoutTime = start => JSON.stringify({ ...start, now: null })

const useRegularLoad = ({ timeOfServer, setNow, loadNews, hasProblem }) => {
  useEffect(() => {
    const moveClock = () => {
      if (timeOfServer.current) {
        const { wall, at } = timeOfServer.current
        setNow(addMinutes(wall, Math.floor((Date.now() - at) / MINUTE)))
      }
    }
    const loadWhenVisible = () => {
      if (!document.hidden) {
        loadNews()
      }
    }
    const timer = setInterval(() => {
      moveClock()
      if ((hasProblem || isTimeToLoad()) && !isDragging()) {
        loadWhenVisible()
      }
    }, CLOCK_STEP)
    document.addEventListener('visibilitychange', loadWhenVisible)
    addEventListener('online', loadWhenVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', loadWhenVisible)
      removeEventListener('online', loadWhenVisible)
    }
  }, [loadNews, hasProblem])
}

export const useCalendarData = say => {
  const [start, setStart] = useState(null)
  const [data, setData] = useState(null)
  const [proposals, setProposals] = useState([])
  const [problem, setProblem] = useState(null)
  const [now, setNow] = useState(null)
  const [day, setDay] = useState(null)
  const [tick, setTick] = useState(0) // It counts the loads: a page that reads more reads it again at each one.
  const range = useRef(null)
  const daysAhead = useRef(0)
  const latestAsked = useRef(0) // On a slow line an old answer can come after a newer one.
  const isKnownToBeCut = useRef(false)
  const timeOfServer = useRef(null)
  const lastLoad = useRef(null)
  const dayOfLoad = useRef(null)

  const takeTime = useCallback(wall => {
    timeOfServer.current = { wall, at: Date.now() }
    setNow(wall)
  }, [])

  const loadRange = useCallback(async () => {
    const asked = range.current
    if (!asked) {
      return
    }
    latestAsked.current += 1
    const number = latestAsked.current
    const answer = await get('/range', asked)
    if (number !== latestAsked.current) {
      return
    }
    setData(answer)
    if (answer.is_cut && !isKnownToBeCut.current) {
      say('These days have more entries than the page can show. Some of them are missing here', { isLong: true })
    }
    isKnownToBeCut.current = answer.is_cut
  }, [])

  // A part of the page has no data, and an empty day would look like a free one. The next load brings all of it.
  const sayNotLoaded = useCallback(error => {
    lastLoad.current = null
    setProblem(error)
    say(error.message, { isError: true })
  }, [])

  // `ahead` is for days that scroll by: so many more days on both sides are loaded at once, before anybody sees them.
  const showRange = (from, to, { ahead = 0 } = {}) => {
    const isLoaded = ahead > 0 && ahead === daysAhead.current && isInside({ from, to }, range.current)
    if (isLoaded) {
      return undefined
    }
    daysAhead.current = ahead
    range.current = { from: addDays(from, -ahead), to: addDays(to, ahead) }
    return loadRange().catch(sayNotLoaded)
  }

  const load = useCallback(async () => {
    try {
      const answer = await get('/start')
      const newStart = answer.first ? await takeSettingsOfBrowser(say) : answer
      sayOtherZone(newStart.settings.zone, say)
      takeTime(newStart.now)
      setStart(newStart)
      const today = newStart.now.slice(0, 10)
      const lastToday = dayOfLoad.current
      dayOfLoad.current = today
      setDay(current => (!current || current === lastToday ? today : current))
      setTick(count => count + 1)
      setProblem(null)
      // "start" has the mark of the last change. All that is asked after it is as new as the mark, or newer.
      const [waiting] = await Promise.all([get('/proposals'), loadRange()])
      setProposals(waiting.proposals)
      lastLoad.current = { start: withoutTime(newStart), day: today, at: Date.now() }
      return newStart
    } catch (error) {
      lastLoad.current = null
      setProblem(error)
      return null
    }
  }, [loadRange, say])

  // Most of the time nothing is new. So a page that is only open asks for the small answer, and loads the rest when that
  // one is another than before. A focus that runs grows with the clock.
  const loadNews = useCallback(async () => {
    const last = lastLoad.current
    const answer = await get('/start').catch(() => null)
    const isKnown = answer && last?.start === withoutTime(answer) && last.day === answer.now.slice(0, 10)
    if (isKnown && !answer.focus && Date.now() - last.at < LONGEST_WITHOUT_LOAD) {
      takeTime(answer.now)
      setProblem(null)
    } else {
      await load()
    }
  }, [load])

  useEffect(() => {
    load()
  }, [])

  useRegularLoad({ timeOfServer, setNow, loadNews, hasProblem: !!problem })

  const show = start?.settings.show
  const drawn = useMemo(() => withoutHidden(data, show), [data, JSON.stringify(show)])
  const places = useMemo(() => byId(start?.places || []), [start?.places])

  return {
    start,
    data,
    drawn,
    places,
    proposals,
    problem,
    now,
    day,
    setDay,
    tick,
    range,
    load,
    loadNews,
    showRange,
    sayNotLoaded,
  }
}
