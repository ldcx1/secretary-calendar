import { useApp } from '../app/context.js'
import { Button } from '../ui/button.jsx'
import { Popover } from '../ui/window.jsx'

export function Scope({ at, title, yes, no, remove, noOne }) {
  const { narrow } = useApp()
  const word = remove ? 'Remove' : 'Change'
  return (
    <Popover at={at} label={`${word} a repeated task`} narrow={narrow} onClose={no}>
      <div className="card scope">
        <div className="head">
          <div className="gap">
            <h3>{word} which days?</h3>
            <p className="quiet">{title}</p>
          </div>
        </div>
        <div className="in">
          {!noOne && (
            <Button data-first="" kind="line" onClick={() => yes('one')}>
              Only this day
            </Button>
          )}
          <Button kind="line" onClick={() => yes('following')}>
            This day and all after it
          </Button>
          <Button kind="line" onClick={() => yes('all')}>
            All days
          </Button>
          <Button onClick={no}>Cancel</Button>
        </div>
      </div>
    </Popover>
  )
}
