import { useId, useState } from 'react'
import { useApp } from '../app/context.js'
import { useKeptWords, useLeave } from '../app/unsaved.jsx'
import { newId, post, put } from '../door.js'
import { TimeField } from '../picker/time-field.jsx'
import { DAYS, length } from '../time.js'
import { Button, Switch } from '../ui/button.jsx'
import { Colors } from '../ui/colors.jsx'
import { Field, Group, TextField } from '../ui/field.jsx'
import { Input } from '../ui/input.jsx'
import { Menu } from '../ui/menu.jsx'
import { Dialog } from '../ui/window.jsx'
import { LengthChips } from './length-chips.jsx'
import { PARTS, WORKDAYS } from './words.js'

const LENGTHS = [30, 45, 60, 90, 120]
const FIRST_GOAL = {
  days: { kind: 'days', days: WORKDAYS },
  times: { kind: 'times', n: 3 },
  hours: { kind: 'hours', n: 5 },
}

const draftOf = habit => ({ name: habit.name, color: habit.color, ...habit.plan, hasFixedTime: !!habit.plan.time })
const newDraft = ({ colors, habits }) => {
  const isFree = color => color !== 'red' && !habits.some(habit => habit.color === color)
  return {
    new_id: newId(),
    name: '',
    color: colors.find(isFree) || 'green',
    minutes: 45,
    time: null,
    hasFixedTime: true,
    part: 'any',
    goal: FIRST_GOAL.days,
    places: [],
  }
}
const isComplete = draft => !!draft.name.trim() && (!draft.hasFixedTime || !!draft.time)
const toServer = draft => ({
  new_id: draft.new_id,
  name: draft.name,
  color: draft.color,
  minutes: draft.minutes,
  time: draft.hasFixedTime ? draft.time : null,
  part: draft.hasFixedTime ? 'any' : draft.part,
  goal: draft.goal,
  places: draft.places,
  frame: !!draft.frame,
  inside: draft.frame ? draft.inside || [] : [],
})

const toggled = (all, one) => (all.includes(one) ? all.filter(x => x !== one) : [...all, one])

export function HabitForm({ id, unsaved }) {
  const { start, closeAndSave } = useApp()
  const habit = start.habits.find(h => h.id === id)
  const [first] = useState(() => (habit ? draftOf(habit) : newDraft(start)))
  const [draft, setDraft] = useState(unsaved || first)
  const isChanged = JSON.stringify(draft) !== JSON.stringify(first)
  const { leave, question } = useLeave(isChanged)
  useKeptWords(isChanged, { is: 'habit', id, unsaved: draft })
  const formId = useId()
  const set = part => setDraft(before => ({ ...before, ...part }))
  const save = e => {
    e.preventDefault()
    if (isComplete(draft)) {
      closeAndSave(
        () => put('/habit', { ...(habit ? { id } : {}), ...toServer(draft) }),
        `${habit ? 'Saved' : 'New habit'}: ${draft.name}`,
        { is: 'habit', id, unsaved: draft },
      )
    }
  }
  return (
    <Dialog
      foot={
        question || (
          <>
            {habit && <MoreMenu habit={habit} />}
            {habit && <p className="quiet">The change starts today. The days before stay.</p>}
            <span className="gap" />
            <Button disabled={!isComplete(draft)} form={formId} kind="main" type="submit">
              {habit ? 'Save for all days' : 'Add the habit'}
            </Button>
          </>
        )
      }
      onClose={leave}
      title={habit ? 'Change the habit' : 'New habit'}
    >
      <form className="form" id={formId} onSubmit={save}>
        <div className="named">
          <Colors onChange={color => set({ color })} value={draft.color} />
          <Input
            aria-label="Name"
            data-first={habit ? undefined : ''}
            maxLength={80}
            onChange={e => set({ name: e.target.value })}
            placeholder="Read a book"
            value={draft.name}
          />
        </div>
        <When draft={draft} set={set} />
        <HowOften goal={draft.goal} minutes={draft.minutes} onChange={goal => set({ goal })} />
        <OtherThings draft={draft} set={set} />
        {start.places.length > 0 && <OnlyAt chosen={draft.places} onChange={places => set({ places })} />}
      </form>
    </Dialog>
  )
}

function MoreMenu({ habit }) {
  const { act, close } = useApp()
  const pause = () => {
    close()
    act(
      () => put('/habit', { id: habit.id, archived: !habit.archived }),
      `${habit.archived ? 'In use' : 'Paused'}: ${habit.name}`,
    )
  }
  const remove = () => {
    close()
    act(() => post(`/habit/${habit.id}/remove`), `Removed: ${habit.name}`)
  }
  return (
    <Menu
      items={[
        { text: habit.archived ? 'Use it again' : 'Pause it (archive)', icon: 'pause', do: pause },
        { text: 'Remove', icon: 'trash', kind: 'danger', do: remove },
      ]}
      label="More for this habit"
      start
    />
  )
}

function When({ draft, set }) {
  const { hasFixedTime, part, time, minutes } = draft
  const chosen = hasFixedTime ? 'time' : part
  const choose = key => set(key === 'time' ? { hasFixedTime: true } : { hasFixedTime: false, part: key })
  return (
    <Group
      help={hasFixedTime ? null : 'It waits in the panel “Without a time”. Pull it into the calendar, or press “Plan”.'}
      title="When"
    >
      <div className="field chips">
        <span aria-label="When" className="quick" role="radiogroup">
          {[['time', 'At a time'], ...PARTS].map(([key, name]) => (
            <button
              aria-checked={chosen === key}
              className="chip"
              key={key}
              onClick={() => choose(key)}
              role="radio"
              type="button"
            >
              {name}
            </button>
          ))}
        </span>
      </div>
      {hasFixedTime && <TimeField label="Time" openAt="18:30" onChange={value => set({ time: value })} value={time} />}
      <TimeField
        kind="length"
        label="Length"
        max={720}
        onChange={value => value && set({ minutes: value })}
        value={minutes}
      />
      <div className="field chips same">
        <span className="quick">
          <LengthChips lengths={LENGTHS} minutes={minutes} onChange={value => set({ minutes: value })} />
        </span>
      </div>
    </Group>
  )
}

function HowOften({ goal, minutes, onChange }) {
  return (
    <Group title="How often">
      <Field label="Goal">
        <select aria-label="How often" onChange={e => onChange(FIRST_GOAL[e.target.value])} value={goal.kind}>
          <option value="days">On days</option>
          <option value="times">Times a week</option>
          <option value="hours">Hours a week</option>
        </select>
      </Field>
      {goal.kind === 'days' ? (
        <DaysOfWeek days={goal.days} onChange={days => onChange({ kind: 'days', days })} />
      ) : (
        <HowMany goal={goal} minutes={minutes} onChange={n => onChange({ ...goal, n })} />
      )}
    </Group>
  )
}

const DaysOfWeek = ({ days, onChange }) => {
  const toggle = day => {
    const next = toggled(days, day).sort()
    if (next.length) {
      onChange(next)
    }
  }
  return (
    <div className="field chips same">
      <span className="days">
        {DAYS.map((name, day) => (
          <button
            aria-label={name}
            aria-pressed={days.includes(day)}
            key={name}
            onClick={() => toggle(day)}
            type="button"
          >
            {name.slice(0, 2)}
          </button>
        ))}
      </span>
    </div>
  )
}

const HowMany = ({ goal, minutes, onChange }) => {
  const isTimes = goal.kind === 'times'
  return (
    <Field label={isTimes ? 'Times a week' : `Hours a week, in blocks of ${length(minutes)}`}>
      <TextField
        aria-label="How many"
        max={isTimes ? 21 : 100}
        min="1"
        onChange={onChange}
        textOf={String}
        type="number"
        value={goal.n}
        valueOf={text => Number(text) || 1}
      />
    </Field>
  )
}

function OtherThings({ draft, set }) {
  const { start } = useApp()
  const inside = draft.inside || []
  const lists = start.lists.filter(list => !list.archived || inside.includes(list.id))
  const help = inside.length
    ? '“Plan” fills the free parts of this time with tasks of these lists first.'
    : 'No list is chosen: “Plan” puts nothing inside by itself.'
  return (
    <Group help={draft.frame ? help : null} title="Other things in it">
      <Switch
        hint="Meetings and tasks may stand in this time, for example in your work"
        on={!!draft.frame}
        onChange={frame => set({ frame })}
      >
        Other things may be inside
      </Switch>
      {draft.frame && (
        <div className="field chips">
          <span>“Plan” puts these lists inside</span>
          <span className="with">
            {lists.map(list => (
              <button
                aria-pressed={inside.includes(list.id)}
                className="chip"
                key={list.id}
                onClick={() => set({ inside: toggled(inside, list.id) })}
                type="button"
              >
                <i className={`dot c-${list.color}`} />
                {list.name}
              </button>
            ))}
          </span>
        </div>
      )}
    </Group>
  )
}

function OnlyAt({ chosen, onChange }) {
  const { start } = useApp()
  return (
    <Group help="Nothing chosen: any place." title="Only possible at">
      <div className="field chips">
        <span className="with">
          {start.places.map(place => (
            <button
              aria-pressed={chosen.includes(place.id)}
              className={`chip place c-${place.color}`}
              key={place.id}
              onClick={() => onChange(toggled(chosen, place.id))}
              type="button"
            >
              <i className="swatch" />
              {place.name}
            </button>
          ))}
        </span>
      </div>
    </Group>
  )
}
