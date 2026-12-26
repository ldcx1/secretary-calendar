import { useApp } from '../app/context.js'
import { door } from '../door.js'
import { Button } from '../ui/button.jsx'
import { Marked } from './marked.jsx'

const FIRST_QUESTIONS = {
  entry: ['When can I postpone this?', 'When is the best time?', 'Make it shorter'],
  special: ['What do I prepare, and when?', 'Give me an idea for this day', 'When do I have time for it?'],
  week: ['Which day is too full?', 'What can wait until next week?', 'Keep one evening free'],
  proposal: ['Why these times?', 'Not so early', 'Make it shorter'],
}
const SUBJECT = { week: 'these days', proposal: 'the proposal' }

export const FirstQuestions = ({ kind, onAsk }) => {
  const { hasModel } = useApp()
  return (
    <div className="empty">
      <p className="quiet">
        It knows {SUBJECT[kind] || 'this entry'}, your free hours and your places. It proposes, and you say yes or no.
        What you write goes to {hasModel ? `the model that ${door.name} uses` : `the agent of ${door.name}`}.
      </p>
      {(FIRST_QUESTIONS[kind] || FIRST_QUESTIONS.entry).map(question => (
        <button className="chip" key={question} onClick={() => onAsk(question)} type="button">
          {question}
        </button>
      ))}
    </div>
  )
}

const Theirs = ({ text }) => (
  <div className="theirs">
    <Marked text={text} />
  </div>
)

const Line = ({ note, who, text }) => {
  if (note) {
    return <p className="note">{text}</p>
  }
  return who === 'you' ? <div className="mine">{text}</div> : <Theirs text={text} />
}

export const Said = ({ said, live }) => (
  <>
    {said.map((line, n) => (
      <Line key={n} {...line} />
    ))}
    {live && <Theirs text={live} />}
  </>
)

const slowWords = () =>
  `No answer yet. The model is slow, or ${door.name} cannot reach it. You can close this: the answer waits here`

export const Works = ({ doing, slow }) => (
  <p className="works" role="status">
    <i />
    <i />
    <i />
    <span>{doing || (slow ? slowWords() : '')}</span>
  </p>
)

export const Trouble = ({ trouble, onAgain, onOpen }) => (
  <div className="trouble" role="alert">
    <p>{trouble.text}</p>
    {trouble.again && (
      <Button kind="line" onClick={() => onAgain(trouble.again, trouble.lost)}>
        Ask again
      </Button>
    )}
    {trouble.isThere && (
      <Button kind="line" onClick={onOpen}>
        Open the chat
      </Button>
    )}
  </div>
)
