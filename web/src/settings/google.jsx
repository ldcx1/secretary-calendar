// Another program sends the copy, so this page shows only what that program wrote down.
import { useEffect, useState } from 'react'
import { useApp } from '../app/context.js'
import { get, post, put } from '../door.js'
import { Button, Switch } from '../ui/button.jsx'
import { Field, Group, TextLine } from '../ui/field.jsx'
import { useRepeat } from '../ui/repeat.js'
import { ago, ListField, SelectField, useSettings } from './fields.jsx'

const LOOK_EACH = 20_000 // milliseconds

export const IN_GOOGLE = [
  ['all', 'Everything'],
  ['busy', 'Only “Busy”'],
  ['none', 'Nothing'],
]

const useGoogle = () => {
  const [{ google }, change] = useSettings()
  return [google, part => change({ google: part })]
}

const OnOff = ({ isMade }) => {
  const [google, change] = useGoogle()
  const rename = name => name && change({ name })
  return (
    <Group help="When this is on, titles, times and places go to Google.">
      <Switch on={google.on} onChange={on => change({ on })}>
        A copy in a Google calendar
      </Switch>
      {google.on && !isMade && (
        <Field label="Its name in Google">
          <TextLine maxLength={80} onSend={rename} type="text" value={google.name} />
        </Field>
      )}
    </Group>
  )
}

const CalendarIsGone = ({ onAnswer }) => (
  <>
    <p>
      <b>The calendar in Google is not there any more.</b> Nothing was changed here.
    </p>
    <p className="with">
      <Button kind="main" onClick={() => onAnswer('new')}>
        Make a new one
      </Button>
    </p>
  </>
)

const ManyDisappeared = ({ count, of, onAnswer }) => (
  <>
    <p>
      <b>
        {count} of {of} entries disappeared in Google at one time.
      </b>{' '}
      Nothing was removed here. Until you answer, nothing comes back from Google.
    </p>
    <p className="with">
      <Button kind="main" onClick={() => onAnswer('again')}>
        A mistake: send them again
      </Button>
      <Button kind="line" onClick={() => onAnswer('deleted')}>
        I deleted them: put them into the bin
      </Button>
    </p>
  </>
)

const Paused = ({ paused }) => {
  const { act } = useApp()
  const answer = text => act(() => post('/google', { answer: text }), 'It happens in the next round')
  return (
    <div className="ask-box" role="alert">
      {paused.why === 'gone' ? (
        <CalendarIsGone onAnswer={answer} />
      ) : (
        <ManyDisappeared count={paused.count} of={paused.of} onAnswer={answer} />
      )}
    </div>
  )
}

const roundWords = ({ last_ok, age, count, error, refused }) => {
  const words = [
    last_ok
      ? `The last good round was ${ago(age)}: ${count} events.`
      : 'No program has sent the copy yet. It needs a sign-in in the terminal: see docs/google.md.',
  ]
  if (error) {
    words.push(`The last try did not work. ${error.text}.`)
  }
  if (refused) {
    words.push(`Events that Google refused: ${refused}.`)
  }
  return words.join(' ')
}

const WhatGoes = () => {
  const [google, change] = useGoogle()
  return (
    <Group help="The details of a special day and a year of birth never go to Google." title="What goes to Google">
      <Switch on={google.habits} onChange={habits => change({ habits })}>
        Habits with a time
      </Switch>
      <Switch hint="As an entry for the whole day" on={google.places} onChange={places => change({ places })}>
        Where you are on each day
      </Switch>
      <Switch on={google.notes} onChange={notes => change({ notes })}>
        The notes too
      </Switch>
    </Group>
  )
}

const Lists = () => {
  const { start, act } = useApp()
  const [google, change] = useGoogle()
  return (
    <Group
      help={['“Only Busy” sends the time without the title.', 'The form of a list has the same choice.']}
      title="Lists"
    >
      <SelectField
        label="A new list"
        onChange={value => change({ new: value })}
        options={IN_GOOGLE}
        value={google.new}
      />
      {start.lists.map(list => (
        <ListField
          key={list.id}
          list={list}
          name={`${list.name} in Google`}
          onChange={value => act(() => put('/simple/list', { id: list.id, google: value }))}
          options={IN_GOOGLE}
          value={list.google || 'all'}
        />
      ))}
    </Group>
  )
}

const WHAT_A_NEW_EVENT_LOSES = {
  busy: 'This list sends only “Busy”. So a new event keeps only its time on your phone.',
  none: 'This list sends nothing to Google. So a new event leaves your phone when it comes here.',
}

const WhatComesBack = () => {
  const { start } = useApp()
  const [google, change] = useGoogle()
  const listWith = id => start.lists.find(list => list.id === id)
  const chosen = listWith(google.list) || listWith('inbox')
  return (
    <Group help="When both sides changed, the change here wins. You can undo each change." title="What comes back">
      <Switch
        hint="New and deleted events, and each new time or title"
        on={google.back}
        onChange={back => change({ back })}
      >
        Take changes from Google
      </Switch>
      {google.back && (
        <SelectField
          hint={WHAT_A_NEW_EVENT_LOSES[chosen.google]}
          label="New events go to"
          onChange={list => change({ list })}
          options={start.lists.map(list => [list.id, list.name])}
          value={chosen.id}
        />
      )}
    </Group>
  )
}

const OnlyInGoogle = ({ others, more }) => (
  <p className="quiet">
    The calendar does not take a repeat that you made in Google. These stay only there: {others.join(', ')}
    {more ? ` and ${more} more` : ''}.
  </p>
)

export function Google() {
  const { tick } = useApp()
  const [google] = useGoogle()
  const [copy, setCopy] = useState(null) // what the other program wrote down
  const read = () =>
    get('/google')
      .then(setCopy)
      .catch(() => {})
  useEffect(() => {
    read()
  }, [tick])
  useRepeat(google.on, LOOK_EACH, read)
  return (
    <>
      <OnOff isMade={copy?.made} />
      {google.on && copy?.paused && <Paused paused={copy.paused} />}
      {google.on && copy && (
        <p className={`state-line ${copy.error ? 'bad' : ''}`} role="status">
          {roundWords(copy)}
        </p>
      )}
      {google.on && (
        <>
          <WhatGoes />
          <Lists />
          <WhatComesBack />
          {copy?.others.length > 0 && <OnlyInGoogle more={copy.more_others} others={copy.others} />}
        </>
      )}
    </>
  )
}
