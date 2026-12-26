import { useEffect, useRef, useState } from 'react'
import { useCloseThis } from '../app/close-this.js'
import { useApp } from '../app/context.js'
import { get, post } from '../door.js'
import { Button } from '../ui/button.jsx'
import { useFocusInside } from '../ui/focus-inside.js'
import { DoneCard, FocusCard, QuestionCard, TimeCard, WentOnCard } from './look-back-cards.jsx'
import { weekWords } from './words.js'

const colorOf = thing => thing?.color
const CARDS = [
  { title: 'The week', Card: DoneCard, color: week => week.days.find(day => day.place)?.place || 'violet' },
  { title: 'The time', Card: TimeCard, color: week => colorOf(week.time[0]) || 'blue' },
  { title: 'The longest quiet time', Card: FocusCard, color: week => colorOf(week.best) || 'teal' },
  { title: 'What went on', Card: WentOnCard, color: week => colorOf(week.went_on[0]) || 'amber' },
  { title: 'One question', Card: QuestionCard, color: () => 'own' },
]
const COLOR_BEFORE_DATA = 'violet'
const LAST = CARDS.length - 1

const useWeek = (monday, onLoad) => {
  const { say } = useApp()
  const closeThis = useCloseThis()
  const [week, setWeek] = useState(null)
  const load = day =>
    get('/numbers/week', { day })
      .then(answer => {
        setWeek(answer)
        onLoad()
      })
      .catch(error => {
        say(error.message, { isError: true })
        closeThis()
      })
  useEffect(() => {
    load(monday)
    post('/numbers/seen', { week: monday }).catch(() => {})
  }, [])
  return [week, load]
}

const useTrack = () => {
  const track = useRef(null)
  const [at, setAt] = useState(0)
  const goTo = n => {
    const to = Math.max(0, Math.min(LAST, n))
    const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
    track.current.scrollTo({ left: to * track.current.clientWidth, behavior: isCalm ? 'instant' : 'smooth' })
  }
  const backToStart = () => {
    setAt(0)
    if (track.current) {
      track.current.scrollLeft = 0
    }
  }
  const follow = () => {
    const { scrollLeft, clientWidth } = track.current
    setAt(Math.round(scrollLeft / clientWidth))
  }
  return { track, at, goTo, backToStart, follow }
}

export function LookBack({ week: monday }) {
  const { close } = useApp()
  const { track, at, goTo, backToStart, follow } = useTrack()
  const [week, load] = useWeek(monday, backToStart)
  const box = useRef(null)
  useFocusInside(box, close)
  const press = e => {
    if (e.target.matches('textarea')) {
      return
    }
    if (e.key === 'ArrowRight') {
      goTo(at + 1)
    }
    if (e.key === 'ArrowLeft') {
      goTo(at - 1)
    }
  }
  const closeOutside = e => {
    if (e.target === e.currentTarget) {
      close()
    }
  }
  return (
    <div className="veil" onPointerDown={closeOutside}>
      <div
        aria-label={week ? `Your week, ${weekWords(week.week)}` : 'Your week'}
        aria-modal="true"
        className={`dialog story c-${week ? CARDS[at].color(week) : COLOR_BEFORE_DATA}`}
        onKeyDown={press}
        ref={box}
        role="dialog"
        tabIndex={-1}
      >
        <Head at={at} onGo={goTo} onLoad={load} week={week} />
        <div className="track" onScroll={follow} ref={track}>
          {week &&
            CARDS.map(({ title, Card }, n) => (
              <section aria-hidden={n !== at} aria-label={title} className="leaf" inert={n !== at} key={title}>
                <small className="kicker">{title}</small>
                <Card week={week} />
              </section>
            ))}
        </div>
        <Foot at={at} onGo={goTo} />
      </div>
    </div>
  )
}

const Head = ({ week, at, onGo, onLoad }) => {
  const { close } = useApp()
  return (
    <header>
      <div className="bars-of" role="group">
        {CARDS.map(({ title }, n) => (
          <button
            aria-current={n === at ? 'step' : undefined}
            aria-label={`Card ${n + 1} of ${CARDS.length}${week ? `: ${title}` : ''}`}
            className={n <= at ? 'on' : ''}
            key={title}
            onClick={() => onGo(n)}
            type="button"
          />
        ))}
      </div>
      <Button disabled={!week?.older} icon="left" label="The week before" onClick={() => onLoad(week.older)} />
      <p>{week ? weekWords(week.week) : ' '}</p>
      <Button disabled={!week?.newer} icon="right" label="The week after" onClick={() => onLoad(week.newer)} />
      <span className="gap" />
      <Button data-first="" icon="close" label="Close" onClick={close} />
    </header>
  )
}

const Foot = ({ at, onGo }) => {
  const { close } = useApp()
  return (
    <footer>
      {at > 0 && (
        <Button kind="line" onClick={() => onGo(at - 1)}>
          Back
        </Button>
      )}
      <span className="gap" />
      {at < LAST ? (
        <Button kind="main" onClick={() => onGo(at + 1)}>
          Next
        </Button>
      ) : (
        <Button kind="line" onClick={close}>
          Done
        </Button>
      )}
    </footer>
  )
}
