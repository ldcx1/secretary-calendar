// The page shows the board and holds no copy of it. A title and a result come from an agent: here they are plain text,
// never markup.
import { useState } from 'react'
import { agentName } from '../agent-name.js'
import { useCloseThis } from '../app/close-this.js'
import { useApp } from '../app/context.js'
import { door, rpc } from '../door.js'
import { TimeField } from '../picker/time-field.jsx'
import { addDays, dayShort, fromToText, length, minutesBetween, timeText } from '../time.js'
import { Button } from '../ui/button.jsx'
import { DayField, Field, Group } from '../ui/field.jsx'
import { Icon } from '../ui/icon.jsx'
import { Popover } from '../ui/window.jsx'
import { cardsOfDay, dayWords } from './lines.js'
import { runWords } from './states.js'

export function AgentsOf({ day }) {
  const { agentBoards, setOpen, where } = useApp()
  const cards = cardsOfDay(agentBoards, day)
  if (!cards.length) {
    return null
  }
  return (
    <button
      className="agents-line"
      onClick={e => setOpen({ is: 'cards', at: where(e.currentTarget), cards })}
      type="button"
    >
      <Icon name="agent" size={14} />
      {dayWords(cards)}
    </button>
  )
}

export function Cards({ at, cards, from }) {
  const { setOpen } = useApp()
  if (cards.length !== 1) {
    return <CardList at={at} cards={cards} />
  }
  const [card] = cards
  const goBack = from && (() => setOpen({ is: 'cards', at, cards: from }))
  return <Card at={at} card={card} goBack={goBack} key={card.board + card.card} />
}

const listWords = card => {
  const end = card.end && card.end !== card.start ? ` to ${timeText(card.end)}` : ''
  return `${agentName(card.agent)}, ${runWords(card)}. ${timeText(card.start)}${end}`
}

function CardList({ at, cards }) {
  const { close, narrow, setOpen } = useApp()
  return (
    <Popover at={at} label="What the agents did" narrow={narrow} onClose={close}>
      <div className="card cards">
        <div className="head">
          <div className="gap">
            <h3>{dayWords(cards)}</h3>
          </div>
          <Button icon="close" label="Close" onClick={close} />
        </div>
        <div className="in">
          <ul className="set">
            {cards.map(card => (
              <li key={card.id}>
                <button onClick={() => setOpen({ is: 'cards', at, cards: [card], from: cards })} type="button">
                  <span className="gap">
                    <b>{card.title}</b>
                    <small>{listWords(card)}</small>
                  </span>
                  <Icon name="right" size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Popover>
  )
}

const isPlanned = card => card.state === 'scheduled'

const headWords = card => {
  if (card.asks) {
    return `${agentName(card.agent)} ${runWords(card)}`
  }
  if (isPlanned(card)) {
    return `${agentName(card.agent)}: a planned start`
  }
  if (card.state === 'running') {
    return `${agentName(card.agent)} works on it`
  }
  return `${agentName(card.agent)}, ${runWords(card)}`
}

const whenWords = card => {
  if (card.asks) {
    return `Since ${dayShort(card.at)}, ${timeText(card.at)}`
  }
  if (!card.end) {
    return `${dayShort(card.start)}, since ${timeText(card.start)}`
  }
  const minutes = Math.max(1, minutesBetween(card.start, card.end))
  return `${dayShort(card.start)}, ${fromToText(card.start, card.end)} (${length(minutes)})`
}

const resultOf = card => {
  if (card.asks) {
    return card.why
  }
  return card.state === 'running' ? '' : card.said || card.result
}

function Card({ at, card, goBack }) {
  const { close, narrow, now, agentBoards, setOpen } = useApp()
  const planned = isPlanned(card)
  const [day, setDay] = useState(planned ? card.start.slice(0, 10) : now.slice(0, 10))
  const [time, setTime] = useState(planned ? card.start.slice(11) : null)
  const task = agentBoards.links.find(link => link.card === card.card && link.board === card.board)
  const board = agentBoards.boards.find(b => b.slug === card.board)
  const result = resultOf(card)
  return (
    <Popover at={at} label={card.title} narrow={narrow} onClose={close}>
      <div className="card cards">
        <div className="head">
          {goBack && <Button icon="left" label="Back" onClick={goBack} />}
          <div className="gap">
            <h3>{card.title}</h3>
            <p className="quiet">
              <Icon name="agent" size={14} />
              {headWords(card)}
            </p>
          </div>
          <Button icon="close" label="Close" onClick={close} />
        </div>
        <div className="in">
          {!planned && (
            <p className="info">
              {whenWords(card)}
              {board ? `. Board: ${board.name}` : ''}
            </p>
          )}
          {result && <p className="said">{result}</p>}
          {(planned || card.asks) && (
            <ChooseTime card={card} day={day} onDay={setDay} onTime={setTime} planned={planned} time={time} />
          )}
          {task && (
            <button className="link" onClick={() => setOpen({ is: 'item', at, id: task.id })} type="button">
              Your task: {task.title}
              <Icon name="right" size={13} />
            </button>
          )}
        </div>
        <footer>
          {door.board && <BoardButton />}
          <span className="gap" />
          {planned && <StartButtons card={card} day={day} time={time} />}
          {card.asks && <LookButton card={card} day={day} time={time} />}
        </footer>
      </div>
    </Popover>
  )
}

function ChooseTime({ card, planned, day, time, onDay, onTime }) {
  const { now, start } = useApp()
  return (
    <Group
      help={planned ? null : 'This makes a task “Look at” in your calendar. You give the answer itself on the board.'}
      title={planned ? null : 'When do you look at it?'}
    >
      <Field label="Day">
        <DayField min={now.slice(0, 10)} none="" onChange={value => value && onDay(value)} value={day} />
      </Field>
      <TimeField
        label={planned ? 'It starts at' : 'Time'}
        openAt={planned ? card.start.slice(11) : start.settings.day_start}
        onChange={onTime}
        value={time}
      />
    </Group>
  )
}

function BoardButton() {
  const { close } = useApp()
  const goToBoard = () => {
    close()
    door.board()
  }
  return (
    <Button kind="line" onClick={goToBoard}>
      Open the board
    </Button>
  )
}

function StartButtons({ card, day, time }) {
  const { say, loadWork } = useApp()
  const closeThis = useCloseThis()
  const [busy, setBusy] = useState(false)
  const chosen = `${day}T${time}`
  const agent = agentName(card.agent)
  const startAt = async (at, said) => {
    setBusy(true)
    try {
      await rpc('later', { board: card.board, card: card.card, at })
      closeThis()
      say(said)
    } catch (error) {
      say(error.message, { isError: true })
      setBusy(false)
    }
    await loadWork()
  }
  return (
    <>
      <Button disabled={busy} kind="line" onClick={() => startAt(null, `${agent} starts in a moment`)}>
        Start now
      </Button>
      <Button
        disabled={busy || !time || chosen === card.start}
        kind="main"
        onClick={() => startAt(chosen, `${agent} starts ${dayShort(chosen)}, ${timeText(chosen)}`)}
      >
        Save
      </Button>
    </>
  )
}

function LookButton({ card, day, time }) {
  const { act, close } = useApp()
  const look = () => {
    const when = time
      ? { start: `${day}T${time}`, all_day: false }
      : { start: day, end: addDays(day, 1), all_day: true }
    close()
    act(
      () => rpc('look', { board: card.board, card: card.card, ...when }),
      `In your calendar: ${dayShort(day)}${time ? `, ${timeText(time)}` : ''}`,
    )
  }
  return (
    <Button kind="main" onClick={look}>
      Add to the calendar
    </Button>
  )
}
