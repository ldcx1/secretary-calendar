import { useEffect, useMemo, useState } from 'react'
import { Agenda } from '../agenda/agenda.jsx'
import { agentName } from '../agent-name.js'
import { rpc } from '../door.js'
import { Grid } from '../grid/grid.jsx'
import { isGrid, isInRows, VIEWS } from '../grid/views.js'
import { PlacesKey } from '../places/key.jsx'
import { PlacesPanel } from '../places/panel.jsx'
import { ghostsOf } from '../plan/ghosts.js'
import { Proposal } from '../plan/proposal.jsx'
import { FirstSteps } from '../side/first-steps.jsx'
import { Side } from '../side/side.jsx'
import { Near } from '../special/coming.jsx'
import { Talk } from '../talk/talk.jsx'
import { dayShort, timeText } from '../time.js'
import { Year } from '../agenda/year.jsx'
import { useApp } from './context.js'
import { blockMover } from './move-block.js'
import { VIEW_NAMES } from './views.js'

/** The words beside a pull. The library does not say when the hand lets a thing from the panel go where no day is. */
const useHint = () => {
  const [hint, setHint] = useState(null)
  useEffect(() => {
    const letGo = () => setHint(null)
    addEventListener('pointerup', letGo)
    return () => removeEventListener('pointerup', letGo)
  }, [])
  return [hint, setHint]
}

function GridView() {
  const app = useApp()
  const {
    act,
    data,
    day,
    first,
    last,
    loadWork,
    moved,
    narrow,
    newTask,
    now,
    places,
    refused,
    agentBoards,
    setOpen,
    shown,
    step,
    view,
    where,
  } = app
  const [hint, setHint] = useHint()
  const ghosts = useMemo(() => ghostsOf(shown, moved, refused, data), [shown, moved, refused, data])

  const startLater = (line, to, { revert }) => {
    const { board, card, agent } = line.cards[0]
    act(
      () => rpc('later', { board, card, at: to.start }),
      `${agentName(agent)} starts ${dayShort(to.start)}, ${timeText(to.start)}`,
    ).then(done => {
      if (!done) {
        revert()
      }
      loadWork()
    })
  }

  return (
    <>
      <Grid
        key={app.start.settings.clock}
        api={app.grid}
        data={app.drawn}
        day={day}
        first={first}
        ghosts={ghosts}
        isSeen={app.isSeen}
        last={last}
        now={now}
        onDay={(day, element) => setOpen({ is: 'day', day, at: where(element) })}
        onDays={(days, element) => {
          if (!app.arranging) {
            setOpen({ is: 'places', days, at: where(element) })
          } else if (days.length > 1) {
            app.arranging.sweepDays(days)
          } else {
            app.arranging.tap(days[0])
          }
        }}
        onFirst={app.sayFirst}
        onHint={(text, bad) => setHint(text && { text, bad })}
        onLater={startLater}
        onMove={blockMover(app)}
        onNew={(draft, _, event) => newTask(draft, null, event)}
        onOpen={app.openBlock}
        onRange={app.showRange}
        onStep={step}
        places={places}
        agentBoards={agentBoards}
        view={view}
      />
      {narrow && !app.arranging && isInRows(VIEWS[view]) && data && <PlacesKey infoByDay={data.places} />}
      {hint && (
        <p aria-live="polite" className={`hint ${hint.bad ? 'bad' : ''}`}>
          {hint.text}
        </p>
      )}
    </>
  )
}

function NearSpecialDay() {
  const { last, narrow, turned, view } = useApp()
  if (!narrow || turned || !['day', 'days3'].includes(view)) {
    return null
  }
  return <Near last={last} />
}

const contentOfPanel = ({ arranging, shown, talk }) => {
  if (arranging) {
    return ['Places', <PlacesPanel />]
  }
  if (talk) {
    return ['Secretary', <Talk key={talk.about + (talk.key || '')} />]
  }
  return shown ? ['Proposal', <Proposal />] : ['Without a time', <Side />]
}

function SidePanel({ className }) {
  const [name, content] = contentOfPanel(useApp())
  return (
    <aside aria-label={name} className={className} key={name}>
      {content}
    </aside>
  )
}

export function Calendar() {
  const { arranging, narrow, showRange, shown, side, talk, view, wide } = useApp()
  const isSideFree = !side && !shown && !talk && !arranging
  return (
    <>
      {!wide && isSideFree && <FirstSteps />}
      <section aria-label={VIEW_NAMES[view]} className="stage">
        <NearSpecialDay />
        {isGrid(view) && <GridView />}
        {view === 'agenda' && <Agenda onRange={showRange} />}
        {view === 'year' && <Year />}
      </section>
      {!narrow && (talk || arranging || (side && view !== 'year')) && <SidePanel className="side" />}
      {narrow && arranging && <SidePanel className="side tray" />}
      {narrow && !arranging && (talk || side) && <SidePanel className="side low" />}
    </>
  )
}
