import { useState } from 'react'
import { agentName } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { door, rpc } from '../door.js'
import { addDays, dayShort } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Field, Group } from '../ui/field.jsx'
import { Icon } from '../ui/icon.jsx'
import { TextArea } from '../ui/input.jsx'
import { Dialog } from '../ui/window.jsx'
import { StartFields, StartWords } from './start.jsx'

const ORDERS = {
  enhance: ['Enhance', 'A clear title, steps, a length and tags', 'edit'],
  plan: ['Plan', 'Cut it into blocks of work, and find the hours', 'plan'],
  rearrange: ['Rearrange', 'A better order for these tasks or days', 'repeat'],
  prepare: ['Prepare', 'Ideas for a gift, or what to get ready. It becomes a task before the day', 'star'],
  do: ['Do it', 'It gets a card on the Kanban board. The result comes back to the task', 'agent'],
}
const NEEDS_TASKS = ['plan', 'do']

const usualOrder = (items, isSpecial, hasModel) => {
  if (isSpecial) {
    return 'prepare'
  }
  if (!hasModel) {
    return 'do'
  }
  return items.length ? 'enhance' : 'rearrange'
}

const aboutOf = ({ items, list, days }) => {
  if (items.length) {
    return items.length === 1 ? items[0].title : `${items.length} tasks`
  }
  if (list) {
    return `The list ${list.name}`
  }
  if (!days) {
    return ''
  }
  const [first, end] = days
  const last = addDays(end, -1)
  return first === last ? dayShort(first) : `${dayShort(first)} to ${dayShort(last)}`
}

function OrderChoice({ chosen, onChange, hasTasks, isSpecial }) {
  const { can, hasModel } = useApp()
  const orders = isSpecial ? ['prepare'] : Object.keys(ORDERS).filter(order => order !== 'prepare')
  const whyNot = order => {
    if (order === 'do') {
      return can.board ? '' : `Not here: ${door.name} has no Kanban board`
    }
    return hasModel ? '' : `Not here: ${door.name} has no model for it`
  }
  const isPossible = order => (hasTasks || !NEEDS_TASKS.includes(order)) && !whyNot(order)
  return (
    <div aria-label="What the agent does" className="whats" role="radiogroup">
      {orders.map(order => {
        const [name, hint, icon] = ORDERS[order]
        return (
          <button
            aria-checked={chosen === order}
            data-first={chosen === order ? '' : undefined}
            disabled={!isPossible(order)}
            key={order}
            onClick={() => onChange(order)}
            role="radio"
            type="button"
          >
            <Icon name={icon} />
            <span>
              <b>{name}</b>
              <small>{whyNot(order) || hint}</small>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function AgentField({ agent, onChange }) {
  const { agents } = useApp()
  const working = agents.filter(agent => !agent.off)
  const choices = working.length ? working : [{ name: 'default' }]
  return (
    <Field label="Agent">
      <select onChange={e => onChange(e.target.value)} value={agent}>
        {choices.map(({ name }) => (
          <option key={name} value={name}>
            {agentName(name)}
          </option>
        ))}
      </select>
    </Field>
  )
}

const PREPARE_WORDS = {
  hint: 'For example “not more than 40 euros” or “something to do together”',
  reads: 'The agent reads the title, the date, the age and your details.',
}
const taskWords = count => ({
  hint: 'For example “not on Friday” or “keep the mornings free”',
  reads: `The agent reads the titles, notes and times of ${count === 1 ? 'this task' : 'these tasks'}.`,
})

export function Assign({ items = [], days = null, list = null, special: isSpecial = false }) {
  const { secretary, close, say, load, loadWork, setOpen, now, hasModel } = useApp()
  const [order, setOrder] = useState(usualOrder(items, isSpecial, hasModel))
  const [agent, setAgent] = useState(secretary)
  const [wish, setWish] = useState('')
  const [isBusy, setBusy] = useState(false)
  const [startAt, setStartAt] = useState(null) // {day, time}, or null: now. Only for "Do it".

  const isForBoard = order === 'do'
  const isLater = isForBoard && !!startAt
  const isStartMissing = isLater && !(startAt.day && startAt.time)
  const words = isSpecial ? PREPARE_WORDS : taskWords(items.length)

  const assign = async () => {
    const today = now.slice(0, 10)
    const [start, end] = days || [today, addDays(today, 7)]
    const scope = { ids: items.map(({ id }) => id), start, end }
    if (list) {
      scope.list_id = list.id
    }
    const body = { agent, what: order, wish, scope }
    if (isLater) {
      body.at = `${startAt.day}T${startAt.time}`
    }
    setBusy(true)
    try {
      await rpc('assign', body)
      await load()
      await loadWork()
      // The list says what happens: no message lies over its buttons.
      setOpen(open => (open?.is === 'assign' ? { is: 'work' } : open))
    } catch (error) {
      say(error.message, { isError: true })
      setBusy(false)
    }
  }

  return (
    <Dialog
      foot={
        <>
          <p className="quiet">
            {isForBoard ? 'You can stop it at any time.' : 'You get a proposal. Nothing changes before you say yes.'}
          </p>
          <span className="gap" />
          <Button disabled={isBusy || isStartMissing} kind="main" onClick={assign}>
            {isBusy ? 'It starts…' : 'Assign'}
          </Button>
        </>
      }
      onClose={close}
      title="Assign to an agent"
    >
      <p className="about">{aboutOf({ items, list, days })}</p>
      <OrderChoice chosen={order} hasTasks={items.length > 0} isSpecial={isSpecial} onChange={setOrder} />
      <Group>
        <AgentField agent={agent} onChange={setAgent} />
        {isForBoard && <StartFields onChange={setStartAt} startAt={startAt} />}
      </Group>
      {isLater && startAt.time && <StartWords agent={agent} startAt={startAt} />}
      <Field hint={words.hint} label="What it must know (if you want)">
        <TextArea maxLength={1000} onChange={e => setWish(e.target.value)} rows={2} value={wish} />
      </Field>
      <p className="quiet">
        {words.reads} They go to {hasModel ? `the model that ${door.name} uses` : `the board of ${door.name}`}.
      </p>
    </Dialog>
  )
}
