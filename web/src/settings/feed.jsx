import { useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { door, get, put } from '../door.js'
import { Button, Switch } from '../ui/button.jsx'
import { Colors } from '../ui/colors.jsx'
import { Group } from '../ui/field.jsx'
import { Icon } from '../ui/icon.jsx'
import { Input } from '../ui/input.jsx'
import { SelectField, TextToCopy, useSettings } from './fields.jsx'

const NEW_LAYER = { name: '', url: '', color: 'gray', private: false }

const PLACES = [
  ['changes', 'What differs from the normal week'],
  ['all', 'Each day'],
  ['none', 'No'],
]

const Address = ({ server, secret, onTurn }) => (
  <TextToCopy text={`${server}/feed/${secret}.ics`}>
    <Button kind="line" onClick={() => onTurn(true)}>
      New address
    </Button>
    <Button kind="line" onClick={() => onTurn(false)}>
      Switch off
    </Button>
  </TextToCopy>
)

function InOtherPrograms() {
  const { act } = useApp()
  const [settings, change] = useSettings()
  const feed = useAnswer(() => get('/feed')) // null: not known. To make an address then would replace the old one.
  const turn = on => act(() => put('/feed', { on }))
  const server = feed?.address || door.home
  return (
    <Group
      help={[
        'With a secret address, another calendar program shows your days.',
        'Everybody who knows the address can read them. Nobody can change them there.',
        feed && !server ? `In ${door.name} this needs the small feed server: see docs/settings.md.` : null,
        feed?.problem ? `CALENDAR_FEED_ADDRESS cannot be used: ${feed.problem}.` : null,
      ]}
      title="Your calendar in other programs"
    >
      {feed?.secret && <Address onTurn={turn} secret={feed.secret} server={server} />}
      {feed && !feed.secret && (
        <button className="row" onClick={() => turn(true)} type="button">
          <span>Make a secret address</span>
          <Icon name="plus" size={16} />
        </button>
      )}
      <SelectField
        hint="A line at the top of the day, for example “Office 11:00 to 19:00”. A trip is one long line"
        label="Your places in it"
        name="Your places in it"
        onChange={feed_places => change({ feed_places })}
        options={PLACES}
        value={settings.feed_places}
      />
      <Switch
        hint="“Mira (30)”. The year of birth and the details are never sent"
        on={settings.send_age}
        onChange={send_age => change({ send_age })}
      >
        Send the age with a birthday
      </Switch>
    </Group>
  )
}

const Layer = ({ layer, onColor, onRemove }) => (
  <li>
    <Colors onChange={onColor} value={layer.color} />
    <span className="gap">
      {layer.name}
      <small>{layer.url}</small>
    </span>
    <Button icon="trash" label={`Remove ${layer.name}`} onClick={onRemove} />
  </li>
)

const LayerForm = ({ onAdd }) => {
  const [layer, setLayer] = useState(NEW_LAYER)
  const set = part => setLayer({ ...layer, ...part })
  const add = async e => {
    e.preventDefault()
    const isAdded = await onAdd(layer)
    if (isAdded) {
      setLayer(current => (current === layer ? NEW_LAYER : current)) // Another one: you write the next layer already.
    }
  }
  return (
    <form className="layer" onSubmit={add}>
      <Colors onChange={color => set({ color })} value={layer.color} />
      <Input aria-label="Name" onChange={e => set({ name: e.target.value })} placeholder="Name" value={layer.name} />
      <Input
        aria-label="Address"
        onChange={e => set({ url: e.target.value })}
        placeholder="https://"
        type="url"
        value={layer.url}
      />
      <Button disabled={!layer.url} kind="line" type="submit">
        Add
      </Button>
      {layer.url && (
        <Switch
          hint="Without this, the calendar refuses an address in a private network"
          on={layer.private}
          onChange={isPrivate => set({ private: isPrivate })}
        >
          This address is in my own network
        </Switch>
      )}
    </form>
  )
}

function Layers() {
  const { data } = useApp()
  const [{ layers }, change] = useSettings()
  const setColor = (at, color) => change({ layers: layers.map((layer, n) => (n === at ? { ...layer, color } : layer)) })
  const remove = at => change({ layers: layers.filter((_, n) => n !== at) })
  return (
    <section className="group">
      <h3>Layers</h3>
      <ul className="set">
        {layers.map((layer, n) => (
          <Layer key={layer.url} layer={layer} onColor={color => setColor(n, color)} onRemove={() => remove(n)} />
        ))}
        <li>
          <LayerForm onAdd={layer => change({ layers: [...layers, layer] })} />
        </li>
      </ul>
      <p className="help">A layer shows dates from another place. You can look at them, but not change them.</p>
      <p className="help">It can be a calendar file (.ics) or a list of dates (.json).</p>
      {data?.layer_problems?.map(problem => (
        <p className="help" key={problem}>
          A problem with a layer. {problem}
        </p>
      ))}
    </section>
  )
}

export const Feed = () => (
  <>
    <InOtherPrograms />
    <Layers />
  </>
)
