import { agentName } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { cardWords } from '../boards/states.js'
import { ageOf, countOf, typeName } from '../special/words.js'
import { addDays, dayMonth, length, minutesBetween, timeText } from '../time.js'
import { Icon } from '../ui/icon.jsx'

export function Row({ block, day, isInside, isInsideItsTask }) {
  const { openBlock } = useApp()
  const open = event => openBlock(block, event.currentTarget)
  if (block.special) {
    return <SpecialRow block={block} onOpen={open} />
  }
  const canBeDone = block.kind === 'task' || block.kind === 'habit'
  const marks = `${block.conflict ? 'clash' : ''} ${isInside ? 'inn' : ''}`
  return (
    <li className={`entry k-${block.kind} c-${block.color} s-${block.state} ${marks}`}>
      <span className="at">{block.all_day ? wholeDayWords(block) : <Hours block={block} />}</span>
      {canBeDone ? <Ring block={block} day={day} /> : <i className="stripe" />}
      <button className="open" onClick={open} type="button">
        {block.parent && !isInsideItsTask && <TaskAbove id={block.parent_id}>{block.parent}</TaskAbove>}
        <span className="tt">{block.title}</span>
        <Facts block={block} />
      </button>
    </li>
  )
}

function SpecialRow({ block, onOpen }) {
  const today = useApp().now.slice(0, 10)
  const { color, special, title } = block
  const count = countOf(block, today)
  return (
    <li className={`entry k-special c-${color} ${count === 'today' ? 'now' : ''}`}>
      <span className="at">{special.at ? timeText(special.at) : 'all day'}</span>
      <i className="em">{special.icon}</i>
      <button className="open" onClick={onOpen} type="button">
        <span className="tt">{title}</span>
        <small>{[typeName(special.type), ageOf(special)].filter(Boolean).join(', ')}</small>
      </button>
      {count && <span className="left">{count}</span>}
    </li>
  )
}

const wholeDayWords = ({ start, end }) => {
  const isOneDay = end <= addDays(start, 1)
  return isOneDay ? 'all day' : `until ${dayMonth(addDays(end, -1))}`
}

const Hours = ({ block: { start, end } }) => (
  <>
    {timeText(start)}
    <small>{timeText(end)}</small>
  </>
)

function Ring({ block, day }) {
  const { tickOff } = useApp()
  const { kind, state, title } = block
  const isOpen = state === 'open'
  return (
    <button
      aria-label={`${isOpen ? 'Done' : 'Open again'}: ${title}`}
      className={`ring big ${kind} ${isOpen ? '' : 'on'}`}
      onClick={() => tickOff({ ...block, day })}
      type="button"
    >
      {!isOpen && <Icon name={state === 'done' ? 'check' : 'close'} size={14} />}
    </button>
  )
}

const listWords = (block, lists) => {
  if (block.kind === 'habit') {
    return `Habit, ${length(minutesBetween(block.start, block.end))}`
  }
  const list = lists.find(l => l.id === block.list_id)
  return list && list.id !== 'inbox' ? list.name : null
}

function Facts({ block }) {
  const { lists } = useApp().start
  const { conflict, steps, work } = block
  const facts = [
    listWords(block, lists),
    steps?.[1] > 0 && `${steps[0]} of ${steps[1]} steps`,
    conflict && 'overlaps',
    work && `${agentName(work.agent)}: ${cardWords(work)}`,
  ]
  return <small>{facts.filter(Boolean).join(' · ')}</small>
}

export function TaskAbove({ id, children }) {
  const { setOpen, where } = useApp()
  const open = event => {
    event.stopPropagation()
    setOpen({ is: 'item', at: where(event.currentTarget.closest('.entry')), id })
  }
  return (
    <span className="up" onClick={open}>
      <span className="read">Part of </span>
      {children}
    </span>
  )
}
