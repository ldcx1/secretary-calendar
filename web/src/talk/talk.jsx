import { useEffect, useLayoutEffect, useRef } from 'react'
import { useApp } from '../app/context.js'
import { door } from '../door.js'
import { spanWords } from '../plan/words.js'
import { addDays, dayShort } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Menu } from '../ui/menu.jsx'
import { useDraft } from './draft.js'
import { FirstQuestions, Said, Trouble, Works } from './lines.jsx'
import { Offer, useOffer } from './offer.jsx'
import { QuestionForm } from './question.jsx'
import { useSession } from './use-session.js'

const whenWords = ({ kind, start, end }) =>
  kind === 'week' ? `${dayShort(start)} to ${dayShort(addDays(start, 6))}` : spanWords(start, end)

const subjectWords = row => {
  if (!row) {
    return ' '
  }
  return row.start ? `${row.title}. ${whenWords(row)}` : row.title
}

const Header = ({ row, onOpen, onDelete, onClose }) => (
  <header>
    <div>
      <h2>Secretary</h2>
      <p className="quiet">{subjectWords(row)}</p>
    </div>
    {row?.session && (
      <Menu
        items={[
          door.talk.open && { text: `Open it in ${door.name}`, icon: 'right', do: onOpen },
          { text: 'Delete this talk', icon: 'trash', kind: 'danger', do: onDelete },
        ]}
        label="More for this talk"
      />
    )}
    <Button icon="close" label="Close. The talk stays" onClick={onClose} />
  </header>
)

const DeleteQuestion = ({ onKeep, onDelete }) => (
  <footer className="end">
    <p>Delete this talk, here and in {door.name}?</p>
    <Button kind="line" onClick={onKeep}>
      Keep it
    </Button>
    <Button kind="bad" onClick={onDelete}>
      Delete
    </Button>
  </footer>
)

export function Talk() {
  const { talk: subject, endTalk, narrow } = useApp()
  const draft = useDraft(subject.about, subject.ask)
  const { talk, send, stop, remove, setDeleting, note, openThere } = useSession(subject, draft)
  const { row, said, live, trouble } = talk
  const { offer, lines } = useOffer(subject.about)
  const box = useRef(null)
  const field = useRef(null)
  useEffect(() => {
    if (!narrow) {
      field.current?.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    box.current.scrollTop = box.current.scrollHeight
  }, [said, live, talk.step, trouble, offer?.id, lines.length])

  const works = talk.step === 'works'
  const waits = talk.step === 'waits'
  const isEmpty = waits && !said.length && !live
  const hasForm = !talk.deleting && !trouble?.end
  return (
    <section aria-label="Talk with the secretary" className="talk">
      <Header onClose={endTalk} onDelete={() => setDeleting(true)} onOpen={openThere} row={row} />
      <div aria-live="polite" className="lines" ref={box}>
        {isEmpty && !trouble?.end && <FirstQuestions kind={row?.kind} onAsk={send} />}
        <Said live={live} said={said} />
        {works && !trouble && <Works doing={talk.doing} slow={talk.slow} />}
        {!works && lines.length > 0 && <Offer lines={lines} offer={offer} onAnswered={note} />}
        {trouble && <Trouble onAgain={send} onOpen={openThere} trouble={trouble} />}
      </div>
      {talk.deleting && <DeleteQuestion onDelete={remove} onKeep={() => setDeleting(false)} />}
      {hasForm && (
        <QuestionForm
          canSend={waits}
          canStop={works && !!row?.session}
          field={field}
          onSend={send}
          onStop={stop}
          onWrite={draft.write}
          text={draft.text}
        />
      )}
    </section>
  )
}
