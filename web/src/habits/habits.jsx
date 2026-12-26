import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get, post, put } from '../door.js'
import { addDays, dayLong, DAYS, dayShort, length, monthName, range, startOfWeek, weekday } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { goalWords, whenWords } from './words.js'

const WEEKS_BACK = 15

const blockOfDay = async (habit, day, isWanted) => {
  const { blocks } = await get('/range', { from: day, to: addDays(day, 1) })
  return blocks.find(block => block.owner === `habit:${habit.id}` && isWanted(block))
}
const openAgain = async (habit, day) => {
  const block = await blockOfDay(habit, day, ({ state }) => state !== 'open')
  return post(`/habit/${habit.id}/day`, { key: block?.key || day, state: 'open' })
}
const markDone = async (habit, day) => {
  const block = await blockOfDay(habit, day, ({ state }) => state === 'open')
  const which = block ? { key: block.key || 'new' } : { key: 'new', day }
  return post(`/habit/${habit.id}/day`, { ...which, state: 'done' })
}

export function Habits() {
  const { setOpen } = useApp()
  const habits = useAnswer(() => get('/habits'))?.habits
  if (!habits) {
    return null
  }
  const inUse = habits.filter(habit => !habit.archived)
  const paused = habits.filter(habit => habit.archived)
  return (
    <section className="page habits">
      <div className="top">
        <h2>Habits</h2>
        <span className="gap" />
        <Button icon="plus" kind="line" onClick={() => setOpen({ is: 'habit' })}>
          New habit
        </Button>
      </div>
      {!inUse.length && (
        <p className="quiet empty">
          No habits yet. A habit is something that you do often. It has a length, and an hour if you want.
        </p>
      )}
      <div className="habit-cards">
        {inUse.map(habit => (
          <HabitCard habit={habit} key={habit.id} />
        ))}
      </div>
      {paused.length > 0 && <Paused habits={paused} />}
    </section>
  )
}

function HabitCard({ habit }) {
  const { setOpen, discuss, canTalk } = useApp()
  const { name, color, plan } = habit
  const change = () => setOpen({ is: 'habit', id: habit.id })
  return (
    <article className={`habit-card c-${color}`}>
      <header>
        <button className="name" onClick={change} type="button">
          <i className="swatch big habit" />
          <span>
            <b>{name}</b>
            <small>
              {length(plan.minutes)}, {goalWords(plan)}, {whenWords(plan)}
            </small>
          </span>
        </button>
        {canTalk && <Button icon="talk" label={`Discuss ${name}`} onClick={() => discuss(`habit:${habit.id}`)} />}
        <Button icon="edit" label={`Change ${name}`} onClick={change} />
      </header>
      <ThisWeek habit={habit} />
      <Score habit={habit} />
      <History marks={habit.marks} />
    </article>
  )
}

const useMonday = () => {
  const { now, start } = useApp()
  return startOfWeek(now.slice(0, 10), start.settings.first_day)
}

function ThisWeek({ habit }) {
  const { act, now } = useApp()
  const today = now.slice(0, 10)
  const monday = useMonday()
  const toggle = day => {
    const isMarked = ['done', 'skipped'].includes(habit.marks[day])
    act(
      () => (isMarked ? openAgain(habit, day) : markDone(habit, day)),
      `${isMarked ? 'Open again' : 'Done'}: ${habit.name}, ${dayShort(day)}`,
    )
  }
  return (
    <div className="week">
      {range(monday, addDays(monday, 7)).map(day => (
        <DayMark day={day} key={day} mark={habit.marks[day]} onToggle={() => toggle(day)} today={today} />
      ))}
    </div>
  )
}

const DayMark = ({ day, today, mark, onToggle }) => (
  <button
    aria-label={`${dayLong(day)}: ${mark || 'not planned'}. Press to change`}
    className={`mark ${mark || 'none'} ${day === today ? 'now' : ''}`}
    disabled={day > today}
    onClick={onToggle}
    title={mark || 'not planned'}
    type="button"
  >
    <small>{DAYS[weekday(day)].slice(0, 2)}</small>
    <i>
      {mark === 'done' && <Icon name="check" size={13} />}
      {mark === 'skipped' && <Icon name="skip" size={11} />}
    </i>
  </button>
)

const count = (n, unit) => `${n} ${n === 1 ? unit.slice(0, -1) : unit}`

const weekWords = ({ unit, done, goal }) =>
  unit === 'hours' ? `${+done.toFixed(1)} of ${goal} h` : `${done} of ${goal}`

const Score = ({ habit }) => (
  <dl>
    <div>
      <dt>This week</dt>
      <dd>{weekWords(habit.week)}</dd>
    </div>
    <div>
      <dt>Streak</dt>
      <dd>{count(habit.streak, habit.unit)}</dd>
    </div>
    <div>
      <dt>Best</dt>
      <dd>{count(habit.best, habit.unit)}</dd>
    </div>
    <div>
      <dt>In 6 months</dt>
      <dd>{habit.total}</dd>
    </div>
  </dl>
)

// The name of a month stands above its first full week.
const MonthNames = ({ mondays }) => (
  <p className="months">
    {mondays.map(monday => (
      <span key={monday}>{Number(monday.slice(8)) <= 7 ? monthName(monday).slice(0, 3) : ''}</span>
    ))}
  </p>
)

function History({ marks }) {
  const { now } = useApp()
  const today = now.slice(0, 10)
  const monday = useMonday()
  const days = range(addDays(monday, -7 * WEEKS_BACK), addDays(monday, 7))
  return (
    <div aria-hidden="true">
      <MonthNames mondays={days.filter((_, index) => index % 7 === 0)} />
      <div className="heat">
        {days.map(day => (
          <i
            className={day <= today && marks[day] === 'done' ? 'done' : ''}
            key={day}
            title={marks[day] ? `${dayShort(day)}: ${marks[day]}` : ''}
          />
        ))}
      </div>
    </div>
  )
}

function Paused({ habits }) {
  const { act } = useApp()
  const takeUp = ({ id, name }) => act(() => put('/habit', { id, archived: false }), `In use: ${name}`)
  return (
    <>
      <h3>Paused</h3>
      <ul className="plain">
        {habits.map(habit => (
          <li key={habit.id}>
            <i className={`swatch big habit c-${habit.color}`} />
            {habit.name}
            <Button kind="line" onClick={() => takeUp(habit)}>
              Use it again
            </Button>
          </li>
        ))}
      </ul>
    </>
  )
}
