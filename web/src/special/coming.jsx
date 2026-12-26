import { useApp } from '../app/context.js'
import { daysBetween } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Count } from './count.jsx'
import { ageOf, dayAndAge, daysLeftText } from './words.js'

const MOST_PINNED = 2
const NEAR = 7 // days

function PinnedDay({ block, today }) {
  const { openBlock } = useApp()
  return (
    <button
      className={`big c-${block.color} ${block.start === today ? 'now' : ''}`}
      onClick={e => openBlock(block, e.currentTarget)}
      type="button"
    >
      <span className="count">
        <Count days={daysBetween(today, block.start)} />
      </span>
      <span className="open">
        <span className="tt">
          <i className="em">{block.special.icon}</i>
          {block.title}
        </span>
        <small>{dayAndAge(block, today)}</small>
      </span>
    </button>
  )
}

function ComingDay({ block, today }) {
  const { openBlock } = useApp()
  return (
    <li>
      <button
        className={`thing special c-${block.color}`}
        onClick={e => openBlock(block, e.currentTarget)}
        type="button"
      >
        <i className="em">{block.special.icon}</i>
        <span className="open">
          <span className="tt">{block.title}</span>
          <small>{dayAndAge(block, today)}</small>
        </span>
        <span className="left">{daysLeftText(daysBetween(today, block.start))}</span>
      </button>
    </li>
  )
}

export function Coming({ most = 5 }) {
  const { data, now, setOpen } = useApp()
  const all = data?.coming || []
  const today = now.slice(0, 10)
  if (!all.length) {
    return null
  }
  const pinned = all.filter(block => block.pinned).slice(0, MOST_PINNED)
  const others = all.filter(block => !pinned.includes(block) && block.start >= today).slice(0, most - pinned.length)
  return (
    <section className="coming">
      <h3>
        Coming up <Button icon="right" label="All special days" onClick={() => setOpen({ is: 'special' })} />
      </h3>
      {pinned.map(block => (
        <PinnedDay block={block} key={block.id} today={today} />
      ))}
      {others.length > 0 && (
        <ul>
          {others.map(block => (
            <ComingDay block={block} key={block.id} today={today} />
          ))}
        </ul>
      )}
    </section>
  )
}

export function Near({ last }) {
  const { data, now, openBlock } = useApp()
  const today = now.slice(0, 10)
  const isNear = ({ start }) => start > last && start > today && daysBetween(today, start) <= NEAR
  const block = (data?.coming || []).find(isNear)
  if (!block) {
    return null
  }
  const age = ageOf(block.special)
  return (
    <button className={`near-day c-${block.color}`} onClick={e => openBlock(block, e.currentTarget)} type="button">
      <i className="em">{block.special.icon}</i>
      <span className="tt">{block.title}</span>
      {age && <small>{age}</small>}
      <span className="left">{daysLeftText(daysBetween(today, block.start))}</span>
    </button>
  )
}
