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

const helpFor = ({ brush, span }, hasHours) => {
  if (span?.last) {
    return 'Now touch the place where you will be.'
  }
  if (!brush) {
    return isByFinger()
      ? 'Touch a place, then the days. Or touch a coloured bar to change it.'
      : 'Pull a place onto a day or an hour. Or take it, and sweep over days or hours.'
  }
  if (!isByFinger()) {
    return 'Sweep over the days, or over the hours of some days.'
  }
  if (span) {
    return 'Touch the last day. For one day, touch it again.'
  }
  return hasHours ? 'Touch an hour. For days, touch the first one at its head.' : 'Touch the first day.'
}

export function PlacesPanel() {
  const { arranging, view } = useApp()
  const { brush, chosen, span, stop } = arranging
  const isMaking = !!brush || !!span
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
      <PlaceChips />
      {!chosen && (
        <p aria-live="polite" className="quiet">
          {helpFor(arranging, isGrid(view) && !isInRows(VIEWS[view]))}
        </p>
      )}
      {isMaking && <SpanForm />}
      {chosen?.stay && <StayCard id={chosen.stay} key={chosen.stay} />}
      {chosen?.days && <DayCard days={chosen.days} key={chosen.days[0]} />}
      {!isMaking && !chosen && <TypedPlace />}
      {!isMaking && <Planned />}
    </div>
  )
}
