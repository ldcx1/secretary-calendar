import { useApp } from '../app/context.js'
import { goalWords, PARTS } from '../habits/words.js'
import { addDays, dayShort, length } from '../time.js'
import { Button } from '../ui/button.jsx'

const nameOfDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' })
const dayName = (day, today) => (day === today ? 'Today' : nameOfDay.format(new Date(`${day}T00:00Z`)))

// A habit without fixed days shows only its first week here: the others follow when you go on.
const withoutLaterWeeks = habits => {
  const firstWeekOf = id => habits.find(habit => !habit.key && habit.habit === id)
  return habits.filter(habit => habit.key || habit === firstWeekOf(habit.habit))
}

// The page has more days than you see: it loads those beside them before you scroll there.
const isVisible = (habit, first, last) => {
  const begin = habit.day || habit.week
  const end = habit.day || addDays(habit.week, 6)
  return begin <= last && end >= first
}

const blockOf = (habit, today) => ({
  owner: `habit:${habit.habit}`,
  key: habit.key,
  day: habit.day || today,
  kind: 'habit',
  title: habit.title,
  color: habit.color,
  minutes: habit.minutes,
  state: 'open',
  all_day: false,
})

const leftWords = (habit, plan) => {
  if (habit.unit === 'hours') {
    return `${+habit.left.toFixed(1)} h left`
  }
  return plan ? `${habit.left} left of ${goalWords(plan)}` : `${habit.left} left`
}

const partOfDay = habit => {
  const [, name] = PARTS.find(([key]) => key === habit.part)
  return habit.part === 'any' ? '' : `, ${name.toLowerCase()}`
}

function HabitToPlace({ habit }) {
  const { start, now, openBlock } = useApp()
  const today = now.slice(0, 10)
  const block = blockOf(habit, today)
  const plan = start.habits.find(({ id }) => id === habit.habit)?.plan
  return (
    <li>
      <button
        className={`thing habit c-${habit.color}`}
        data-pull={JSON.stringify(block)}
        onClick={e => openBlock(block, e.currentTarget)}
        type="button"
      >
        <i className="ring habit" />
        <span className="open">
          <span className="tt">{habit.title}</span>
          <small>
            {length(habit.minutes)}
            {partOfDay(habit)}. {habit.key ? dayName(habit.day, today) : leftWords(habit, plan)}
            {habit.week > today && `, week of ${dayShort(habit.week)}`}
          </small>
        </span>
      </button>
    </li>
  )
}

export function HabitsToPlace() {
  const { start, data, first, last, setOpen } = useApp()
  const habits = withoutLaterWeeks((data?.to_place || []).filter(habit => isVisible(habit, first, last)))
  return (
    <section>
      <h3>
        Habits to place <Button icon="plus" label="New habit" onClick={() => setOpen({ is: 'habit' })} />
      </h3>
      {!habits.length && (
        <p className="quiet">{start.habits.length ? 'All habits have their time in these days.' : 'No habits yet.'}</p>
      )}
      <ul>
        {habits.map((habit, n) => (
          <HabitToPlace habit={habit} key={habit.habit + (habit.key || habit.week || n)} />
        ))}
      </ul>
    </section>
  )
}
