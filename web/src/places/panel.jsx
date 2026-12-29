import { useRef } from 'react'
import { useApp } from '../app/context.js'
import { isGrid, isInRows, VIEWS } from '../grid/views.js'
import { useBackOfWindow } from '../ui/back.js'
import { Button } from '../ui/button.jsx'
import { isByFinger } from './arranging.js'
import { PlaceChips } from './chips.jsx'
import { DayCard } from './day-card.jsx'
import { Planned } from './planned.jsx'
import { SpanForm } from './span-form.jsx'
import { StayCard } from './stay-card.jsx'
import { TypedPlace } from './typed-place.jsx'

/** `hasSmallDays`: in the year of a phone the days are too small for a finger, and a touch opens the month. */
const helpFor = ({ brush, span }, { hasHours, hasSmallDays } = {}) => {
  const isTouch = isByFinger()
  if (span?.last) {
    return `Now ${isTouch ? 'touch' : 'choose'} the place where you will be.`
  }
  if (!brush) {
    return isTouch
      ? 'Touch a place, then the days. Or touch a coloured bar to change it.'
      : 'Pull a place onto a day or an hour. Or take it, and sweep over days or hours.'
  }
  if (!isTouch) {
    return 'Sweep over the days, or over the hours of some days.'
  }
  if (hasSmallDays) {
    return `Touch the month of the ${span ? 'last' : 'first'} day.`
  }
  if (span) {
    return 'Touch the last day. For one day, touch it again.'
  }
  return hasHours ? 'Touch an hour. For days, touch the first one at its head.' : 'Touch the first day.'
}

/** The agenda has no days to pull to. So you write it, or choose two days, and then the places come. */
function WithoutDays() {
  const { span } = useApp().arranging
  return (
    <>
      <TypedPlace />
      <SpanForm />
      {span?.last && (
        <>
          <p aria-live="polite" className="quiet">
            {helpFor({ span })}
          </p>
          <PlaceChips />
        </>
      )}
    </>
  )
}

function WithDays() {
  const { arranging, narrow, view } = useApp()
  const { brush, chosen, span } = arranging
  const daysHere = { hasHours: isGrid(view) && !isInRows(VIEWS[view]), hasSmallDays: narrow && view === 'year' }
  const isMaking = !!brush || !!span
  return (
    <>
      <PlaceChips />
      {!chosen && (
        <p aria-live="polite" className="quiet">
          {helpFor(arranging, daysHere)}
        </p>
      )}
      {isMaking && <SpanForm />}
      {!isMaking && !chosen && <TypedPlace />}
    </>
  )
}

export function PlacesPanel() {
  const { arranging, view } = useApp()
  const { brush, chosen, span, stop } = arranging
  const latestBack = useRef(null)
  latestBack.current = arranging.stepBack
  useBackOfWindow(latestBack)
  return (
    <div className="places-panel">
      <header>
        <h2>Places</h2>
        <Button kind="main" onClick={stop}>
          Done
        </Button>
      </header>
      {view === 'agenda' ? !chosen && <WithoutDays /> : <WithDays />}
      {chosen?.stay && <StayCard id={chosen.stay} key={chosen.stay} />}
      {chosen?.days && <DayCard days={chosen.days} key={chosen.days[0]} />}
      {!brush && !span && <Planned />}
    </div>
  )
}
