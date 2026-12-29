import { useRef } from 'react'
import { useApp } from '../app/context.js'
import { WaitsForYou } from '../boards/waits.jsx'
import { useDragSource } from '../grid/drag-source.js'
import { PlacesOfSide } from '../places/side.jsx'
import { Coming } from '../special/coming.jsx'
import { Button } from '../ui/button.jsx'
import { FirstSteps } from './first-steps.jsx'
import { HabitsToPlace } from './habits.jsx'
import { TasksWithoutDay } from './tasks.jsx'
import { WaitingForYou } from './waiting.jsx'

export function Side() {
  const { narrow, setSide } = useApp()
  const box = useRef(null)
  useDragSource(box)
  return (
    <div className="to-place" ref={box}>
      {narrow && (
        <header>
          <h2>Without a time</h2>
          <Button icon="close" label="Close" onClick={() => setSide(false)} />
        </header>
      )}
      <Coming />
      <PlacesOfSide />
      <FirstSteps />
      <WaitingForYou />
      <WaitsForYou />
      <HabitsToPlace />
      <TasksWithoutDay />
      <p className="quiet tip">
        {narrow
          ? 'Hold a thing, then pull it onto the calendar.'
          : 'Pull a thing onto the calendar. Pull it to an hour, and it has a time.'}
      </p>
    </div>
  )
}
