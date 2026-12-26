import { agentName } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { door, rpc } from '../door.js'
import { Button } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { Popover } from '../ui/window.jsx'
import { cardWords } from './states.js'

const HAS_ENDED = ['done', 'archived', 'gone']

export function CardOfTask({ work }) {
  const lastLines = (work.result || '').trim().split('\n').slice(-5).join('\n')
  const isGone = work.state === 'gone'
  return (
    <div className="agent-note">
      <Icon name="agent" size={15} />
      <div className="gap">
        <b>{agentName(work.agent)}</b>: {cardWords(work)}
        {lastLines && <p className="said">{lastLines}</p>}
        {work.look && HAS_ENDED.includes(work.state) && (
          <p>{isGone ? 'The card is not on the board any more.' : 'The card is finished.'} You can tick this task.</p>
        )}
        {door.board && !isGone && (
          <button className="link" onClick={() => door.board()} type="button">
            Open the board
            <Icon name="right" size={13} />
          </button>
        )}
      </div>
    </div>
  )
}

const removeTitle = (cards, count) => {
  if (count === 1) {
    return 'An agent has this task'
  }
  return cards === 1 ? 'An agent has one of these tasks' : `Agents have ${cards} of these tasks`
}

export function RemoveWithCard({ at, itemsWithCard, count = 1, onRemove }) {
  const { close, narrow, act, loadWork } = useApp()
  const removeTasks = () => {
    close()
    onRemove()
  }
  const removeWithCards = async () => {
    close()
    const areStopped = await act(async () => {
      for (const item of itemsWithCard) {
        await rpc('halt', { id: item.id })
      }
    })
    if (areStopped) {
      onRemove()
      loadWork()
    }
  }
  return (
    <Popover at={at} label="Remove" narrow={narrow} onClose={close}>
      <div className="card scope">
        <div className="head">
          <div className="gap">
            <h3>{removeTitle(itemsWithCard.length, count)}</h3>
            <p className="quiet">{itemsWithCard.map(item => item.title).join(', ')}</p>
          </div>
        </div>
        <div className="in">
          <Button data-first="" kind="line" onClick={removeTasks}>
            Remove only the {count === 1 ? 'task' : 'tasks'}
          </Button>
          <Button kind="line" onClick={removeWithCards}>
            Remove, and stop the {itemsWithCard.length === 1 ? 'card' : 'cards'} too
          </Button>
          <Button onClick={close}>Cancel</Button>
        </div>
      </div>
    </Popover>
  )
}
