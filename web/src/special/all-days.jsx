import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get, patch } from '../door.js'
import { daysBetween, timeText } from '../time.js'
import { Button } from '../ui/button.jsx'
import { TextArea } from '../ui/input.jsx'
import { OneMoment } from '../ui/one-moment.jsx'
import { useLine } from '../ui/use-line.js'
import { Dialog } from '../ui/window.jsx'
import { Count } from './count.jsx'
import { ageOf, detailsHint, longDay, withCapital } from './words.js'

function Details({ card }) {
  const { act } = useApp()
  const save = note => {
    const [, id] = card.owner.split(':')
    return act(() => patch(`/item/${id}`, { set: { note } }), `Saved: ${card.title}`)
  }
  const { text, write, send } = useLine(card.text, save)
  return (
    <TextArea
      aria-label={`Details: ${card.title}`}
      onBlur={send}
      onChange={write}
      placeholder={detailsHint(card.special.type)}
      rows={1}
      value={text}
    />
  )
}

function DayCard({ card, today }) {
  const { openBlock } = useApp()
  const { special } = card
  const large = card.pinned && 'large in “Coming up”'
  const when = [longDay(card.start, today), special.at && timeText(special.at), ageOf(special), large]
  return (
    <li className={`c-${card.color} ${card.start === today ? 'now' : ''}`}>
      <button className="open" onClick={e => openBlock(card, e.currentTarget)} type="button">
        <span className="count">
          <Count days={daysBetween(today, card.start)} />
        </span>
        <i className="em">{special.icon}</i>
        <span className="tt">{card.title}</span>
        <small>{when.filter(Boolean).join(', ')}</small>
        {special.type === 'payday' && <small>{withCapital(card.words)}</small>}
      </button>
      <Details card={card} />
    </li>
  )
}

export function SpecialDays() {
  const { close, now, newTask } = useApp()
  const cards = useAnswer(() => get('/special'))?.cards
  const today = now.slice(0, 10)
  return (
    <Dialog
      foot={
        <>
          <p className="quiet">The details stay here. They never go into the feed, a copy in Google or a reminder.</p>
          <span className="gap" />
          <Button icon="plus" kind="line" onClick={e => newTask({ kind: 'special', day: today }, e.currentTarget)}>
            New
          </Button>
        </>
      }
      onClose={close}
      size="wide"
      title="Special days"
    >
      {!cards && <OneMoment />}
      {cards?.length === 0 && (
        <p className="quiet">Nothing here yet. Add a birthday, an anniversary, a payday or a day that you wait for.</p>
      )}
      <ul className="day-cards">
        {cards?.map(card => (
          <DayCard card={card} key={card.id} today={today} />
        ))}
      </ul>
    </Dialog>
  )
}
