import { useEffect } from 'react'
import { useApp } from '../app/context.js'
import { post } from '../door.js'
import { wordsOfAnswer } from '../plan/words.js'
import { Button } from '../ui/button.jsx'
import { cardOf } from './card-words.js'

const NAMES_THAT_LEFT = 5

export const useOffer = about => {
  const { proposals, setShownProposalId, data, setDay } = useApp()
  const offer = proposals.find(proposal => proposal.state === 'open' && proposal.scope?.talk === about)
  const lines = (offer?.lines || []).filter(line => line.state === 'open')
  useEffect(() => {
    if (!offer) {
      return
    }
    setShownProposalId(offer.id)
    const starts = lines.map(line => line.start).filter(Boolean)
    const firstDay = starts.sort()[0]?.slice(0, 10)
    if (!firstDay || !data) {
      return
    }
    const isOnThePage = firstDay >= data.start && firstDay < data.end
    if (!isOnThePage) {
      setDay(firstDay)
    }
  }, [offer?.id])
  return { offer, lines }
}

const Line = ({ line: { color, time, title, warn, words } }) => (
  <li className={`c-${color}`}>
    <span>{title}</span>
    {time && <small>{time}</small>}
    {words && <small>{words}</small>}
    {warn && <small className="bad">{warn}</small>}
  </li>
)

const Left = ({ titles }) => {
  const more = titles.length - NAMES_THAT_LEFT
  return (
    <small>
      Not in it any more: {titles.slice(0, NAMES_THAT_LEFT).join(', ')}
      {more > 0 && ` and ${more} more`}
    </small>
  )
}

export function Offer({ offer, lines, onAnswered }) {
  const { act, endTalk, moved, setShownProposalId, show, start } = useApp()
  const card = cardOf(lines, { lists: start.lists, moved })
  const more = lines.length - card.lines.length
  const answer = async (body, said, note) => {
    const done = await act(() => post(`/proposals/${offer.id}`, body), wordsOfAnswer(said))
    if (done) {
      setShownProposalId(null)
      onAnswered(`${note}: ${offer.title}`)
    }
  }
  const accept = () => answer({ yes: lines.map(line => line.id), no: [], moved }, 'It is in the calendar', 'Accepted')
  const refuse = () => answer({ yes: [], no: 'all' }, 'Refused. Nothing changed', 'Refused')
  const showAll = () => {
    endTalk()
    show(offer)
  }
  const left = offer.scope?.left || []
  return (
    <div className="offer">
      <b>{offer.title}</b>
      <ul>
        {card.lines.map(line => (
          <Line key={line.id} line={line} />
        ))}
      </ul>
      {!card.isAll && (
        <small>{more > 0 ? `And ${more} more` : 'There is more to read'}. Details shows all of it.</small>
      )}
      {left.length > 0 && <Left titles={left} />}
      <footer>
        <Button kind="main" onClick={card.isAll ? accept : showAll}>
          {card.isAll ? 'Accept' : 'Details'}
        </Button>
        <Button kind="line" onClick={refuse}>
          Refuse
        </Button>
        {card.isAll && (
          <>
            <span className="gap" />
            <Button onClick={showAll}>Details</Button>
          </>
        )}
      </footer>
    </div>
  )
}
