import { agentName } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { dayShort, usualLength } from '../time.js'
import { Icon } from '../ui/icon.jsx'
import { ASKS } from './states.js'

const pulled = (card, minutes) => ({
  card: { board: card.board, card: card.card },
  title: `Look at: ${card.title}`,
  kind: 'task',
  state: 'open',
  color: 'gray',
  minutes,
  all_day: false,
})

export function WaitsForYou() {
  const { agentBoards, setOpen, where, start } = useApp()
  if (!agentBoards?.waits.length) {
    return null
  }
  const minutes = usualLength(start.settings, 'inbox')
  return (
    <section>
      <h3>Waits for you</h3>
      <ul>
        {agentBoards.waits.map(card => (
          <li key={card.board + card.card}>
            <button
              className="thing wait"
              data-pull={JSON.stringify(pulled(card, minutes))}
              onClick={e => setOpen({ is: 'cards', at: where(e.currentTarget), cards: [card] })}
              type="button"
            >
              <Icon name="agent" size={19} />
              <span className="open">
                <span className="tt">{card.title}</span>
                <small>
                  {agentName(card.agent)} {ASKS[card.asks]}, {dayShort(card.at)}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {agentBoards.more_waits > 0 && (
        <p className="quiet more-waits">And {agentBoards.more_waits} more on the board.</p>
      )}
    </section>
  )
}
