import { useState } from 'react'
import { useApp } from '../app/context.js'
import { Icon } from '../ui/icon.jsx'
import { Dialog } from '../ui/window.jsx'
import { Agents } from './agents.jsx'
import { Changes } from './changes.jsx'
import { Feed } from './feed.jsx'
import { General } from './general.jsx'
import { Google } from './google.jsx'
import { Import } from './import.jsx'
import { Programs } from './programs.jsx'
import { Reminders } from './reminders.jsx'

const PARTS = {
  calendar: { name: 'Calendar', icon: 'calendar', Page: General },
  remind: { name: 'Reminders', icon: 'bell', Page: Reminders },
  agents: { name: 'Agents', icon: 'agent', Page: Agents },
  import: { name: 'Import', icon: 'copy', Page: Import },
  feed: { name: 'Feed and layers', icon: 'list', Page: Feed },
  programs: { name: 'Programs', icon: 'key', Page: Programs },
  google: { name: 'Google copy', icon: 'phone', Page: Google },
  changes: { name: 'Changes', icon: 'undo', Page: Changes },
}

export function Settings({ part: first = 'calendar' }) {
  const { close, narrow } = useApp()
  const [chosen, setChosen] = useState(first)
  const { Page } = PARTS[chosen]
  return (
    <Dialog onClose={close} size="wide tall" title="Settings">
      <div className="settings">
        <nav aria-label="Settings">
          {Object.entries(PARTS).map(([key, { name, icon }]) => (
            <button
              aria-current={chosen === key ? 'true' : undefined}
              className="nav"
              key={key}
              onClick={() => setChosen(key)}
              type="button"
            >
              {!narrow && <Icon name={icon} size={16} />}
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="part">
          <Page />
        </div>
      </div>
    </Dialog>
  )
}
