// The server chooses the findings of the day, so all devices show the same ones.
import { useState } from 'react'
import { useApp } from '../app/context.js'
import { post } from '../door.js'
import { dayMonth } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Menu } from '../ui/menu.jsx'
import { Chart } from './charts.jsx'

const SHOWN = 3
const LATER = {
  hours: 'After {need} focus rounds this card can show your best hours.',
  real: 'After {need} finished tasks of one list with focus time you see your plan beside the real time.',
  habit: 'After {need} days of one habit you see when it works best.',
  full: 'After {need} days with a plan you see how much fits into a day.',
  weekday: 'After {need} weeks you see your strong day of the week.',
  lately: 'After {need} weeks you see what is different from before.',
}

// A finding that you hide keeps its place while the page is open, so that you can show it again.
const useHiding = cards => {
  const { say } = useApp()
  const [hidden, setHidden] = useState({}) // the finding of each id, with `place`
  const warn = error => say(error.message, { isError: true })
  const hide = (card, place) =>
    post('/numbers/hide', { id: card.id })
      .then(() => setHidden(before => ({ ...before, [card.id]: { ...card, place } })))
      .catch(warn)
  const showAgain = card =>
    post('/numbers/hide', { id: card.id, on: false })
      .then(() => setHidden(({ [card.id]: _, ...others }) => others))
      .catch(warn)

  const placeOf = card => card.place ?? cards.indexOf(card)
  const shown = [...cards.filter(card => !hidden[card.id]), ...Object.values(hidden)]
    .sort((a, b) => placeOf(a) - placeOf(b))
    .slice(0, SHOWN)
  return { shown, isHidden: card => !!hidden[card.id], hide, showAgain }
}

export function Findings({ data }) {
  const { shown, isHidden, hide, showAgain } = useHiding(data.cards)
  const later = data.later.slice(0, SHOWN - shown.length)
  return (
    <section aria-label="What stands out" className="stands">
      <h3>
        What stands out
        <small>{data.found > SHOWN ? `${SHOWN} of ${data.found} findings. Tomorrow brings others` : ''}</small>
      </h3>
      <div className="finds">
        {shown.map((card, n) =>
          isHidden(card) ? (
            <Hidden key={card.id} onShow={() => showAgain(card)} />
          ) : (
            <Finding card={card} key={card.id} onHide={() => hide(card, n)} place={n} week={data.week} />
          ),
        )}
        {later.map(rule => (
          <Later key={rule.rule} {...rule} />
        ))}
        {!shown.length && !later.length && (
          <article className="find soon">
            <h4>Nothing stands out now. Your weeks look like each other, and that is a finding too.</h4>
          </article>
        )}
      </div>
    </section>
  )
}

const Hidden = ({ onShow }) => (
  <article className="find gone">
    <p>This stays away for four weeks.</p>
    <Button kind="line" onClick={onShow}>
      Show it again
    </Button>
  </article>
)

const Later = ({ rule, have, need }) => (
  <article className="find soon">
    <h4>{(LATER[rule] || '').replace('{need}', need)}</h4>
    <p className="meter">
      <i style={{ width: `${(have / need) * 100}%` }} />
    </p>
    <p className="quiet">{have} so far</p>
  </article>
)

const useFinding = card => {
  const { act, say, show, setDay } = useApp()
  const [busy, setBusy] = useState(false)
  const apply = async () => {
    setBusy(true)
    const answer = await act(() => post('/numbers/use', { id: card.id }))
    setBusy(false)
    if (answer?.proposal) {
      const starts = answer.proposal.lines.map(line => line.start).filter(Boolean)
      if (starts.length) {
        setDay(starts.sort()[0].slice(0, 10))
      }
      show(answer.proposal)
    } else if (answer?.said) {
      say(answer.said, { undoId: answer.change, isLong: true })
    }
  }
  return { busy, apply }
}

const showTheTime = () => {
  document.querySelector('.numbers .closer')?.scrollIntoView({ behavior: 'smooth' })
  dispatchEvent(new CustomEvent('calendar-numbers', { detail: 'time' }))
}

// A number stays with its unit at the end of a line.
const withUnits = text =>
  text.replace(/(\d) (?=(h|min|%)(\W|$))/g, '$1\u00a0').replace(/\bh (?=\d+\u00a0min)/g, 'h\u00a0')

// "4 open tasks" is how it is at this moment, so it has no "since".
const fromWords = ({ from, since }) =>
  /^\d+ open/.test(from) ? `From ${from}` : `From ${from} since ${dayMonth(since)}`

function Finding({ card, place, week, onHide }) {
  const { setOpen, goDay, discuss, canTalk, hasModel } = useApp()
  const { busy, apply } = useFinding(card)
  const { act } = card
  const makeSmaller = act.or === 'assign' && hasModel
  const asksFirst = act.asks && !makeSmaller
  const showBehind = () => setOpen({ is: 'numbers', title: card.title, card })
  const assign = () => setOpen({ is: 'assign', items: [act.item] })
  const steps = {
    behind: showBehind,
    day: () => goDay(act.day),
    habit: () => setOpen({ is: 'habit', id: act.id }),
    where: showTheTime,
    use: makeSmaller ? assign : apply,
  }
  const talk = () =>
    discuss(card.about || `week:${week}`, { ask: `${card.title} (from ${card.from}) What do you recommend?` })
  return (
    <article className={`find ${card.color ? `c-${card.color}` : 'c-own'}`} style={{ '--card': place }}>
      <div className="pic">
        <Chart chart={card.chart} />
      </div>
      <h4>{withUnits(card.title)}</h4>
      <button className="from" onClick={showBehind} type="button">
        {fromWords(card)}
      </button>
      <footer>
        <Button
          aria-describedby={`asks-${place}`}
          disabled={busy}
          kind="tint"
          onClick={steps[act.do]}
          title={act.asks ? 'You see a proposal. Nothing moves before you say yes.' : undefined}
        >
          {makeSmaller ? 'Make it smaller' : act.text}
        </Button>
        <small className="asks" id={`asks-${place}`}>
          {asksFirst ? 'asks first' : ''}
        </small>
        {canTalk && <Button icon="talk" label="Discuss it with the secretary" onClick={talk} />}
        <Menu
          items={[
            { text: 'See what is behind it', icon: 'list', do: showBehind },
            makeSmaller && { text: act.text, icon: 'plan', do: apply },
            { text: 'Hide it for four weeks', icon: 'close', do: onHide },
          ]}
          label="More for this finding"
        />
      </footer>
    </article>
  )
}
