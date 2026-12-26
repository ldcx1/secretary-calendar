import { authorInWords, isProgramOrAgent } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get } from '../door.js'
import { is12 } from '../time.js'
import { Button } from '../ui/button.jsx'
import { useSettings } from './fields.jsx'

const WHO = { you: 'You', planner: 'Planner', google: 'Google' }
const MOMENT = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }

const whoWords = who => (isProgramOrAgent(who) ? `The ${authorInWords(who)}` : WHO[who] || 'Calendar')

function Change({ change, onUndo }) {
  const [settings] = useSettings()
  const moment = { ...MOMENT, timeZone: settings.zone, hour12: is12() }
  return (
    <li className={change.undone_at ? 'off' : ''}>
      <span className="gap">
        <b>{change.title}</b>
        <small>
          {whoWords(change.who)}, {new Date(change.at).toLocaleString('en-GB', moment)}
        </small>
      </span>
      {change.undone_at && <small>undone</small>}
      {!change.undone_at && change.rows > 0 && (
        <Button kind="line" onClick={onUndo}>
          Undo
        </Button>
      )}
    </li>
  )
}

export function Changes() {
  const { undo } = useApp()
  const changes = useAnswer(() => get('/changes'))?.changes
  return (
    <>
      <div className="explain">
        <p>These are the last changes, with the name of who made them.</p>
        <p>“Undo” works until something newer changes the same thing.</p>
      </div>
      <ul className="changes">
        {changes?.map(change => (
          <Change change={change} key={change.id} onUndo={() => undo(change.id)} />
        ))}
      </ul>
    </>
  )
}
