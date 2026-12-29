import { authorInWords } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { post } from '../door.js'
import { isGrid, isInRows, VIEWS } from '../grid/views.js'
import { compareText, length } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Change } from './change.jsx'
import { wordsOfAnswer } from './words.js'

// A proposal about one entry is discussed in the talk of this entry. So an entry has one talk.
const talkAbout = proposal => {
  if (proposal.scope?.talk) {
    return proposal.scope.talk
  }
  const [owner, ...others] = new Set(proposal.lines.map(line => line.owner))
  return owner && !others.length ? owner : `proposal:${proposal.id}`
}

const authorOf = ({ by }) => `The ${by === 'planner' ? 'planner' : authorInWords(by)}`

const AFTER_ALL_DAYS = '9'

const useAnswer = proposal => {
  const { act, moved, show } = useApp()
  return async (yes, no, words) => {
    const answer = await act(() => post(`/proposals/${proposal.id}`, { yes, no, moved }), wordsOfAnswer(words))
    if (answer && !answer.left) {
      show(null)
    }
  }
}

export function Proposal() {
  const { moved, refused, setDay, setRefused, setView, show, shown: proposal, view } = useApp()
  const answer = useAnswer(proposal)
  const waiting = proposal.lines
    .filter(line => line.state === 'open')
    .sort((a, b) => compareText(a.start || AFTER_ALL_DAYS, b.start || AFTER_ALL_DAYS))
  const missed = proposal.scope?.missed || []

  const showInCalendar = line => {
    const start = moved[line.id]?.start || line.start
    if (!start) {
      return
    }
    setDay(start.slice(0, 10))
    const hasHours = isGrid(view) && !isInRows(VIEWS[view])
    const needsHours = line.do !== 'stay' || !isGrid(view)
    if (!hasHours && needsHours) {
      setView('week')
    }
  }
  const turnRefused = id => {
    const others = refused.filter(other => other !== id)
    setRefused(refused.includes(id) ? others : [...refused, id])
  }
  return (
    <div className="proposal">
      <header>
        <div>
          <h2>{proposal.title}</h2>
          <p className="quiet">
            {authorOf(proposal)}. {waiting.length > 1 && `${waiting.length} changes. `}Nothing moves before you say yes.
          </p>
        </div>
        <Button icon="close" label="Close. The proposal waits" onClick={() => show(null)} />
      </header>
      <ul>
        {waiting.map(line => (
          <Change
            isRefused={refused.includes(line.id)}
            key={line.id}
            line={line}
            ownTime={moved[line.id]}
            onOpen={() => showInCalendar(line)}
            onRefuse={() => turnRefused(line.id)}
            onYes={() => answer([line.id], [], `Yes: ${line.title}`)}
          />
        ))}
      </ul>
      {!waiting.length && <p className="quiet">There is nothing to put on the calendar.</p>}
      {missed.length > 0 && <Missed things={missed} />}
      {waiting.some(line => line.start && line.do !== 'stay') && (
        <p className="quiet">Pull a dashed block to another hour if you want a change.</p>
      )}
      <Foot answer={answer} proposal={proposal} waiting={waiting} />
    </div>
  )
}

const Missed = ({ things }) => (
  <div className="missed">
    <h3>This did not fit</h3>
    <ul>
      {things.map(({ minutes, title, why }, index) => (
        <li key={index}>
          <b>{title}</b>
          {minutes ? `, ${length(minutes)}` : ''}
          <small>{why}</small>
        </li>
      ))}
    </ul>
  </div>
)

function Foot({ answer, proposal, waiting }) {
  const { canTalk, discuss, refused } = useApp()
  const accepted = waiting.map(line => line.id).filter(id => !refused.includes(id))
  return (
    <footer>
      <Button kind="line" onClick={() => answer([], 'all', 'Refused. Nothing changed')}>
        {proposal.lines.length > 1 ? 'Refuse all' : 'Refuse'}
      </Button>
      {canTalk && (
        <Button
          icon="talk"
          kind="line"
          label="Discuss it with the secretary"
          onClick={() => discuss(talkAbout(proposal), { proposal: proposal.id })}
        />
      )}
      <span className="gap" />
      <Button disabled={!accepted.length} kind="main" onClick={() => answer(accepted, refused)}>
        {refused.length ? `Accept ${accepted.length}` : 'Accept all'}
      </Button>
    </footer>
  )
}
