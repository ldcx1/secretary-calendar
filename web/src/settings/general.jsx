import { useApp } from '../app/context.js'
import { door } from '../door.js'
import { SlowField } from '../picker/slow-field.jsx'
import { DAYS, length } from '../time.js'
import { Switch } from '../ui/button.jsx'
import { Group } from '../ui/field.jsx'
import { Icon } from '../ui/icon.jsx'
import { SelectField, useSettings } from './fields.jsx'

const GAPS = [0, 5, 10, 15, 30].map(minutes => [minutes, minutes ? length(minutes) : 'none'])
const FIRST_DAYS = [0, 5, 6].map(day => [day, DAYS[day]])
const CLOCKS = [
  [24, '24 hours (15:30)'],
  [12, '12 hours (3:30 pm)'],
]
const SHOWN = [
  ['places', 'Places as the background of the day'],
  ['habits', 'Habits'],
  ['focus', 'Focus time, as a thin line'],
  ['done', 'Done tasks and habits'],
  ['layers', 'Dates of the layers'],
]
const COLOR_BY = [
  ['list', 'as the list'],
  ['priority', 'as the priority'],
  ['tag', 'as the first tag'],
]
const FOCUS_TIMES = [
  ['work', 'One round'],
  ['rest', 'Short break'],
  ['long', 'Long break'],
]
const ROUNDS = [2, 3, 4, 5, 6].map(n => [n, `${n} rounds`])

// The field tells its value also when nothing is new.
const TimeSetting = ({ value, onChange, ...rest }) => {
  const changeIfNew = next => next !== value && onChange(next)
  return <SlowField {...rest} onChange={changeIfNew} value={value} />
}

function NewTasks() {
  const { narrow } = useApp()
  const [settings, change] = useSettings()
  return (
    <Group title="New tasks">
      <Switch
        hint={`The form asks when a task has a day, but no time. “No time”${narrow ? '' : ' (N)'} is an answer too`}
        on={settings.ask_time}
        onChange={ask_time => change({ ask_time })}
      >
        Ask for the time
      </Switch>
      <TimeSetting
        kind="length"
        label="Usual length"
        max={480}
        onChange={minutes => change({ length: minutes })}
        value={settings.length}
      />
    </Group>
  )
}

function YourDay() {
  const [settings, change] = useSettings()
  return (
    <Group help="“Plan” and the free hours use only these hours." title="Your day">
      <TimeSetting label="Starts at" onChange={day_start => change({ day_start })} value={settings.day_start} />
      <TimeSetting label="Ends at" onChange={day_end => change({ day_end })} value={settings.day_end} />
      <SelectField
        label="Free time between blocks"
        onChange={minutes => change({ gap: +minutes })}
        options={GAPS}
        value={settings.gap}
      />
    </Group>
  )
}

const zonesWith = own => {
  const known = Intl.supportedValuesOf?.('timeZone') || []
  const zones = known.includes(own) ? known : [own, ...known]
  return zones.map(zone => [zone, zone.replaceAll('_', ' ')])
}

function WeekAndClock() {
  const [settings, change] = useSettings()
  return (
    <Group title="Week and clock">
      <SelectField
        label="The week starts on"
        onChange={day => change({ first_day: +day })}
        options={FIRST_DAYS}
        value={settings.first_day}
      />
      <SelectField
        label="Clock"
        onChange={hours => change({ clock: +hours })}
        options={CLOCKS}
        value={settings.clock}
      />
      <SelectField
        label="Time zone"
        onChange={zone => change({ zone })}
        options={zonesWith(settings.zone)}
        value={settings.zone}
      />
    </Group>
  )
}

function ShownInCalendar() {
  const { agentBoards } = useApp()
  const [settings, change] = useSettings()
  const { show } = settings
  return (
    <Group title="Show in the calendar">
      {SHOWN.map(([key, text]) => (
        <Switch key={key} on={show[key]} onChange={on => change({ show: { [key]: on } })}>
          {text}
        </Switch>
      ))}
      {agentBoards && (
        <Switch
          hint={agentBoards.boards.length ? null : 'There is no board with a card yet'}
          on={agentBoards.on}
          onChange={on => change({ cards: { on } })}
        >
          Runs of the agents, as thin lines
        </Switch>
      )}
    </Group>
  )
}

function Look() {
  const { look, setLook, setOpen } = useApp()
  const [settings, change] = useSettings()
  const looks = [
    ['site', 'of the calendar'],
    ['theme', `as the theme of ${door.name}`],
  ]
  return (
    <Group title="Look">
      <SelectField
        label="Colour of the blocks"
        onChange={color_by => change({ color_by })}
        options={COLOR_BY}
        value={settings.color_by}
      />
      {door.themed && <SelectField label="Look" onChange={setLook} options={looks} value={look} />}
      <button className="row" onClick={() => setOpen({ is: 'week' })} type="button">
        <span>Places and the normal week</span>
        <Icon name="right" size={15} />
      </button>
    </Group>
  )
}

function Focus() {
  const [{ focus }, change] = useSettings()
  return (
    <Group title="Focus">
      {FOCUS_TIMES.map(([key, text]) => (
        <TimeSetting
          key={key}
          kind="length"
          label={text}
          max={240}
          onChange={minutes => change({ focus: { [key]: minutes } })}
          value={focus[key]}
        />
      ))}
      <SelectField
        label="Long break after"
        onChange={rounds => change({ focus: { every: +rounds } })}
        options={ROUNDS}
        value={focus.every}
      />
    </Group>
  )
}

export function General() {
  const { start } = useApp()
  return (
    <>
      <NewTasks />
      <YourDay />
      <WeekAndClock />
      <ShownInCalendar />
      <Look />
      <Focus />
      <p className="help">
        Your data is in <code>{start.folder}</code>. It stays there when you remove the calendar.
      </p>
      <p className="help">Version {start.version}</p>
    </>
  )
}
