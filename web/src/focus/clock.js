// The time of a focus. "pomodoro" is a round of some minutes that counts down, "stopwatch" counts up.
import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { door, post } from '../door.js'
import { minutesBetween } from '../time.js'

const MINUTE = 60_000 // milliseconds

// The server keeps whole minutes. This device remembers the second of the start, and the note until the focus ends.
const keptOf = focus => {
  const kept = door.storage.get('focus')
  return kept?.id === focus.id ? kept : {}
}
export const timeOfStart = (focus, now) => keptOf(focus).at ?? Date.now() - minutesBetween(focus.start, now) * MINUTE

export const noteOf = focus => keptOf(focus).note || ''
export const keepNote = (focus, note, now) =>
  door.storage.set('focus', { id: focus.id, at: timeOfStart(focus, now), note })

export const useSeconds = focus => {
  const { now } = useApp()
  const [measured, setMeasured] = useState({ id: null, seconds: 0 })
  useEffect(() => {
    if (!focus) {
      return undefined
    }
    const start = timeOfStart(focus, now)
    const measure = () => {
      const seconds = Math.floor((Date.now() - start) / 1000)
      setMeasured({ id: focus.id, seconds: Math.max(0, seconds) })
    }
    measure()
    const timer = setInterval(measure, 1000)
    return () => clearInterval(timer)
  }, [focus?.id])
  const isOfRoundBefore = measured.id !== focus?.id
  return isOfRoundBefore ? 0 : measured.seconds
}

export const isRound = kind => kind === 'pomodoro'

export const secondsToShow = (kind, seconds, secondsOfRound) =>
  isRound(kind) ? Math.max(0, secondsOfRound - seconds) : seconds

export const clockText = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

export const useFocus = () => {
  const { start, act } = useApp()
  const settings = start.settings.focus // {work, rest, long: a long rest, every: after so many rounds}

  const begin = body =>
    act(async () => {
      const started = await post('/focus', body)
      door.storage.set('focus', { id: started.id, at: Date.now() })
      return started
    })
  const stop = (body = {}, text = 'The focus is on the calendar') => act(() => post('/focus/stop', body), text)

  return { focus: start.focus, settings, secondsOfRound: settings.work * 60, begin, stop }
}
