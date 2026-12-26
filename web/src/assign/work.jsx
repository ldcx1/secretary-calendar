import { agentName, authorName } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { CAN_STOP, cardWords } from '../boards/states.js'
import { rpc } from '../door.js'
import { addDays } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Dialog } from '../ui/window.jsx'

const stateOf = order => {
  if (order.state === 'working') {
    return 'works on it…'
  }
  if (order.state === 'failed') {
    return order.error
  }
  const count = order.lines.filter(line => line.state === 'open').length
  return `${count} ${count === 1 ? 'change waits' : 'changes wait'} for you`
}

function Order({ order }) {
  const { close, show, act } = useApp()
  const isWorking = order.state === 'working'
  const look = () => {
    close()
    show(order)
  }
  const stop = () => act(() => rpc('stop', { id: order.id }), `${isWorking ? 'Stopped' : 'Removed'}: ${order.title}`)
  return (
    <li>
      <span className="gap">
        <b>{order.title}</b>
        <small className={order.state === 'failed' ? 'bad' : ''}>
          {authorName(order.by)}: {stateOf(order)}
        </small>
      </span>
      {order.state === 'open' ? (
        <Button kind="main" onClick={look}>
          Look
        </Button>
      ) : (
        <Button kind="line" onClick={stop}>
          {isWorking ? 'Stop' : 'Remove'}
        </Button>
      )}
    </li>
  )
}

function TaskOfAgent({ task }) {
  const { act, loadWork } = useApp()
  const canStop = !task.look && CAN_STOP.includes(task.state)
  const stop = () => act(() => rpc('halt', { id: task.id }), `Stopped: ${task.title}`).then(loadWork)
  return (
    <li>
      <span className="gap">
        <b>{task.title}</b>
        <small className={task.state === 'blocked' ? 'bad' : ''}>
          {agentName(task.agent)}: {cardWords(task)}
          {task.result ? `. ${task.result.split('\n')[0]}` : ''}
        </small>
      </span>
      {canStop && (
        <Button kind="line" onClick={stop}>
          Stop
        </Button>
      )}
    </li>
  )
}

function AssignDays() {
  const { setOpen, day, now, view } = useApp()
  const today = now.slice(0, 10)
  const first = day > today ? day : today
  const isOneDay = view === 'day'
  return (
    <Button
      icon="agent"
      kind="line"
      onClick={() => setOpen({ is: 'assign', days: [first, addDays(first, isOneDay ? 1 : 7)] })}
    >
      {isOneDay ? 'Assign this day' : 'Assign these 7 days'}
    </Button>
  )
}

export function Work() {
  const { canAssign, close, hasModel, proposals, work } = useApp()
  const orders = proposals.filter(proposal => proposal.by !== 'planner')
  const isEmpty = !orders.length && !work.length
  return (
    <Dialog
      foot={
        <>
          {!isEmpty && canAssign && <p className="quiet">A task: open it, then “Assign”.</p>}
          <span className="gap" />
          {hasModel && <AssignDays />}
        </>
      }
      onClose={close}
      title="What the agents do"
    >
      {isEmpty && (
        <p className="quiet">
          No agent works on your calendar. Open a task and choose “Assign”, or give some days to an agent.
        </p>
      )}
      {orders.length > 0 && (
        <ul className="work">
          {orders.map(order => (
            <Order key={order.id} order={order} />
          ))}
        </ul>
      )}
      {work.length > 0 && (
        <>
          <h3>Tasks that an agent does</h3>
          <ul className="work">
            {work.map(task => (
              <TaskOfAgent key={task.id} task={task} />
            ))}
          </ul>
        </>
      )}
    </Dialog>
  )
}
