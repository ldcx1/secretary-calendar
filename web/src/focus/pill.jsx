// This clock ends a round when its time is over, so it stands on each page of the calendar.
import { useEffect, useRef } from 'react'
import { useApp } from '../app/context.js'
import { door } from '../door.js'
import { Icon } from '../ui/icon.jsx'
import { clockText, isRound, noteOf, secondsToShow, timeOfStart, useFocus, useSeconds } from './clock.js'
import { isResting, keepRest } from './rest.js'

export function FocusPill() {
  const { setTab, tab, now, tick } = useApp()
  const { focus, stop, secondsOfRound, settings } = useFocus()
  const seconds = useSeconds(focus)
  const isOver = isRound(focus?.kind) && seconds >= secondsOfRound
  const isEnding = useRef(false)
  const lastTick = useRef(tick)
  lastTick.current = tick

  const endRound = async () => {
    isEnding.current = true
    const isNew = keepRest(focus, timeOfStart(focus, now) + secondsOfRound * 1000, settings)
    if (isNew) {
      door.note('The focus round is done', focus.title)
    }
    const advice = isResting() ? '. Take a break' : ''
    const end = { id: focus.id, minutes: settings.work, note: noteOf(focus) }
    const tryIt = () => stop(end, `${settings.work} minutes are done${advice}`)
    const tickOfTry = lastTick.current
    const isEnded = await tryIt()
    if (!isEnded && lastTick.current !== tickOfTry) {
      await tryIt() // The connection came back while this try still waited, and the effect below did not see it.
    }
    isEnding.current = false
  }

  // Without a connection the round cannot end. So each load tries it again.
  useEffect(() => {
    if (isOver && !isEnding.current) {
      endRound()
    }
  }, [isOver, tick])

  if (!focus || tab === 'focus') {
    return null
  }
  return (
    <button className="pill" onClick={() => setTab('focus')} title={`Focus: ${focus.title}`} type="button">
      <Icon name="focus" size={15} />
      {clockText(secondsToShow(focus.kind, seconds, secondsOfRound))}
      <span>{focus.title}</span>
    </button>
  )
}
