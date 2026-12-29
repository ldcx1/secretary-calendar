import { Button, Choice } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { Menu } from '../ui/menu.jsx'
import { Heading } from './bar.jsx'
import { useApp } from './context.js'
import { VIEW_NAMES } from './views.js'

const FIRST_VIEWS = [
  ['day', 'Day', '1'],
  ['week', 'Week', '2'],
  ['month', 'Month', '3'],
  ['agenda', 'Agenda', '5'],
]
const MORE_VIEWS = Object.entries(VIEW_NAMES).filter(([view]) => !FIRST_VIEWS.some(([first]) => first === view))

function StepDays() {
  const { turn, setDay, now } = useApp()
  return (
    <span className="step-days">
      <Button icon="left" label="Back" onClick={() => turn(-1)} />
      <Button kind="line" onClick={() => setDay(now.slice(0, 10))}>
        Today
      </Button>
      <Button icon="right" label="Forward" onClick={() => turn(1)} />
    </span>
  )
}

function ViewList() {
  const { view, setView } = useApp()
  return (
    <select aria-label="View" onChange={e => setView(e.target.value)} value={view}>
      {Object.entries(VIEW_NAMES).map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </select>
  )
}

function ViewChoice() {
  const { view, setView } = useApp()
  const isOneOfMore = MORE_VIEWS.some(([key]) => key === view)
  return (
    <span className="views">
      <Choice label="View" onChange={setView} options={FIRST_VIEWS} value={view} />
      <Menu
        items={MORE_VIEWS.map(([key, name]) => ({ text: name, do: () => setView(key) }))}
        kind={isOneOfMore ? 'on' : ''}
        label="More views"
      >
        {isOneOfMore ? VIEW_NAMES[view] : null}
        <Icon name="down" size={14} />
      </Menu>
    </span>
  )
}

export function CalendarBar() {
  const { arrange, arranging, narrow, wide, setOpen, side, setSide } = useApp()
  return (
    <div className="bar second">
      {!narrow && <Heading />}
      <StepDays />
      <span className="gap" />
      {narrow ? <ViewList /> : <ViewChoice />}
      {!narrow && (
        <Button
          aria-pressed={!!arranging}
          icon="place"
          kind="line"
          label="Places: change where you are (O)"
          onClick={() => (arranging ? arranging.stop() : arrange())}
        >
          {wide ? 'Places' : null}
        </Button>
      )}
      <Button
        icon="plan"
        kind="soft"
        label="Plan: find a time for habits and tasks (P)"
        onClick={() => setOpen({ is: 'plan' })}
      >
        {wide ? 'Plan' : null}
      </Button>
      <Button aria-pressed={side} icon="panel" label="Things without a time (S)" onClick={() => setSide(!side)} />
    </div>
  )
}
