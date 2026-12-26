import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { get, post } from '../door.js'
import { Before } from '../picker/before-field.jsx'
import { SlowField } from '../picker/slow-field.jsx'
import { Switch } from '../ui/button.jsx'
import { Field, Group, TextLine } from '../ui/field.jsx'
import { useRepeat } from '../ui/repeat.js'
import { ago, useSettings } from './fields.jsx'

const KINDS = [
  ['event', 'Events'],
  ['task', 'Tasks'],
  ['habit', 'Habits'],
]
const WAY = { matrix: 'Matrix', ntfy: 'ntfy' }
const WHY = [
  [/answered 401|answered 403/, 'it does not take the token, or the account is not in the room'],
  [/answered 404/, 'it does not know this room'],
  [/no connection/, 'there is no connection'],
]
const LOOK_EACH = 5000
const TEST_IS_LATE = 120 // seconds

const secondsSince = at => (Date.now() - Date.parse(at)) / 1000
const capital = text => text[0].toUpperCase() + text.slice(1)

const When = () => {
  const [{ remind }, change] = useSettings()
  return (
    <Group title="When">
      {KINDS.map(([kind, name]) => (
        <Before
          key={kind}
          label={name}
          OwnTime={SlowField}
          onChange={minutes => change({ remind: { [kind]: minutes || [] } })}
          value={remind[kind]}
        />
      ))}
    </Group>
  )
}

const Server = ({ way, example, room, title, help }) => {
  const [settings, change] = useSettings()
  const set = part => change({ [way]: part })
  return (
    <Group help={help} title={title}>
      <Field label="Server">
        <TextLine onSend={url => set({ url })} placeholder={example} type="url" value={settings[way].url} />
      </Field>
      <Field label={room.label}>
        <TextLine
          onSend={text => set({ [room.key]: text })}
          placeholder={room.example}
          type="text"
          value={settings[way][room.key]}
        />
      </Field>
      <Switch
        hint="Without this, the calendar refuses an address in a private network"
        on={settings[way].private}
        onChange={isPrivate => set({ private: isPrivate })}
      >
        This server is in my own network
      </Switch>
    </Group>
  )
}

const lastWords = last => {
  if (!last) {
    return 'Nothing sent yet'
  }
  const when = ago(secondsSince(last.at))
  if (!last.error) {
    return `Works. The last message was ${when}`
  }
  const known = WHY.find(([pattern]) => pattern.test(last.error))
  return `${capital(when)}: ${known?.[1] || last.error}`
}

const testWords = startedAt => {
  if (!startedAt) {
    return 'Send a test'
  }
  return secondsSince(startedAt) > TEST_IS_LATE
    ? 'No program sends the reminders: see docs/settings.md'
    : 'The test is on its way'
}

const Messages = ({ sent, onTest }) => {
  const [settings, change] = useSettings()
  const ways = Object.entries(sent?.ways || {})
  return (
    <Group help="The token of a server stands in a file, and not on this page: see docs/settings.md." title="Messages">
      <Switch
        hint="Off: the message says only “15:00 A task”"
        on={settings.remind_title}
        onChange={remind_title => change({ remind_title })}
      >
        With the title
      </Switch>
      {ways.map(([way, last]) => (
        <div className={`field sent ${last?.error ? 'bad' : ''}`} key={way}>
          <span>{WAY[way]}</span>
          <span role="status">{lastWords(last)}</span>
        </div>
      ))}
      {ways.length > 0 && (
        <button className="row" disabled={!!sent.test} onClick={onTest} type="button">
          <span>{testWords(sent.test)}</span>
        </button>
      )}
    </Group>
  )
}

export function Reminders() {
  const { act, tick } = useApp()
  const [sent, setSent] = useState(null) // {ways: {matrix: the last message, ...}, test: when a test began}
  const read = () =>
    get('/reminders')
      .then(setSent)
      .catch(() => {})
  useEffect(() => {
    read()
  }, [tick])
  useRepeat(!!sent?.test, LOOK_EACH, read)
  const sendTest = async () => {
    const answer = await act(() => post('/reminders'), 'The test comes within half a minute')
    if (answer) {
      setSent(answer)
    }
  }
  const hasBoth = Object.keys(sent?.ways || {}).length === 2
  return (
    <>
      <When />
      <Server
        example="https://matrix.example.org"
        help="Your answer in the room goes to the agent that sits there."
        room={{ key: 'room', label: 'Room', example: '#secretary:example.org' }}
        title="Into a Matrix room"
        way="matrix"
      />
      <Server
        example="https://ntfy.example.org"
        help={hasBoth ? 'ntfy gets a reminder only when Matrix does not take it.' : null}
        room={{ key: 'topic', label: 'Topic', example: 'calendar' }}
        title="To an ntfy server"
        way="ntfy"
      />
      <Messages onTest={sendTest} sent={sent} />
    </>
  )
}
