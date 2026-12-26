// The server calculates all of it with fixed rules (core/numbers/). Each number opens what is behind it.
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get } from '../door.js'
import { dayLong } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { Closer } from './closer.jsx'
import { Findings } from './findings.jsx'
import { ThisWeek } from './this-week.jsx'
import { Today } from './today.jsx'
import { weekWords } from './words.js'

export function Numbers() {
  const { setOpen, narrow } = useApp()
  const data = useAnswer(() => get('/numbers/page'))
  if (!data) {
    return <section aria-busy="true" className="page numbers" />
  }
  const behind = (title, question, words) => setOpen({ is: 'numbers', title, question, words })
  const lookBack = () => setOpen({ is: 'lookback', week: data.look_back.week })
  const isReady = data.look_back.new // the look back that nobody saw yet
  const isEmpty = !data.since && !data.day.blocks.length
  const thisWeek = !isEmpty && <ThisWeek behind={behind} data={data} />
  const lastWeek = weekWords(data.look_back.week)
  return (
    <section className={`page numbers ${isEmpty ? 'starts' : ''}`}>
      <div className="top">
        <h2>Numbers</h2>
        <span className="gap" />
        {data.since && !narrow && !isReady && (
          <Button icon="play" kind="line" onClick={lookBack}>
            Your week
          </Button>
        )}
      </div>
      {isReady && <LookBackCard onOpen={lookBack} text={`${lastWeek}. Five short cards`} title="Your week is ready" />}
      <Today behind={behind} day={data.day} />
      {!narrow && thisWeek}
      <Findings data={data} />
      {narrow && thisWeek}
      {data.since ? (
        <Closer behind={behind} data={data} />
      ) : (
        <p className="quiet later-on">
          Later you see a map of your hours, where the time went and a year of days. It starts when you finish the first
          thing.
        </p>
      )}
      {data.since && narrow && !isReady && <LookBackCard calm onOpen={lookBack} text={lastWeek} title="Your week" />}
      <Rules movesSince={data.moves_since} since={data.since} />
    </section>
  )
}

const LookBackCard = ({ title, text, calm, onOpen }) => (
  <button className={calm ? 'ready calm' : 'ready'} onClick={onOpen} type="button">
    <span>
      <b>{title}</b>
      <small>{text}</small>
    </span>
    <i>
      <Icon name="play" />
    </i>
  </button>
)

const dayWords = (day, now) => {
  const year = day.slice(0, 4)
  return year === now.slice(0, 4) ? dayLong(day) : `${dayLong(day)} ${year}`
}

function Rules({ since, movesSince }) {
  const { now } = useApp()
  return (
    <details className="explain">
      <summary>How this counts</summary>
      <h3>Where the numbers come from</h3>
      <p>Fixed rules count here, not an AI model.</p>
      {since && <p>The first day with data is {dayWords(since, now)}.</p>}
      {movesSince && <p>Moves to another day are known since {dayWords(movesSince, now)}.</p>}

      <h3>When you see a pattern</h3>
      <p>
        The calendar looks at the last 12 weeks. It compares only days of the same kind, for example a work day with a
        work day.
      </p>
      <p>It shows a pattern only when all of this is true:</p>
      <ul>
        <li>There are at least 8 cases on each side.</li>
        <li>The difference is large, for most patterns a quarter or more.</li>
        <li>The older weeks and the newer weeks show the same.</li>
        <li>Chance alone makes such a difference less than 1 time in 100.</li>
      </ul>
      <p>A pattern says that two things come together. It does not say that one causes the other.</p>

      <h3>How your time counts</h3>
      <p>Each minute counts one time. The first one that fits takes it:</p>
      <ol>
        <li>Focus that you measured</li>
        <li>A task or an event</li>
        <li>A habit</li>
        <li>A habit with other things in it</li>
      </ol>
      <p>A subtask takes its time from its task.</p>
      <p>
        Something that you did not measure counts with its planned length when it is done. An event counts when it is
        over.
      </p>
      <p>The work of an agent is not your time.</p>

      <h3>When you hide a finding</h3>
      <p>It stays away for four weeks. The same happens when you refuse all that it proposes.</p>
    </details>
  )
}
