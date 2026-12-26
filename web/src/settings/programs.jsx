// The keys of other programs. docs/keys.md and docs/mcp.md say what a program does with one.
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { door, get, post } from '../door.js'
import { dayWithYear } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Field, Group } from '../ui/field.jsx'
import { Icon } from '../ui/icon.jsx'
import { Input } from '../ui/input.jsx'
import { TextToCopy } from './fields.jsx'

const RIGHTS = {
  read: {
    choice: 'only read',
    does: 'Reads',
    help: 'It sees the whole calendar with all notes.',
  },
  propose: {
    choice: 'read and propose',
    does: 'Reads and proposes',
    help: [
      'It sees the whole calendar with all notes.',
      'It proposes changes, and nothing changes before you say yes. Choose this for an AI.',
    ],
  },
  write: {
    choice: 'read and write',
    does: 'Reads and writes',
    help: [
      'It sees the whole calendar with all notes. It changes the calendar without a question.',
      'Choose this only for a program that you wrote or that you trust.',
      'Never choose it for an AI. A text in your calendar, for example an invitation, can trick it.',
    ],
  },
}
const NEW_KEY = { name: '', right: 'propose' }

const lastUseWords = (used, today) => {
  if (!used) {
    return 'not used yet'
  }
  return used === today ? 'used today' : `last used ${dayWithYear(used)}`
}

const Program = ({ program: { name, right, used }, onRemove }) => {
  const { now } = useApp()
  const [isAsking, setAsking] = useState(false)
  const remove = () => {
    setAsking(false)
    onRemove()
  }
  const about = `${RIGHTS[right].does}, ${lastUseWords(used, now.slice(0, 10))}`
  return (
    <li>
      <span className="gap">
        {name}
        <small>{isAsking ? 'Remove its key? This cannot be undone.' : about}</small>
      </span>
      {isAsking ? (
        <>
          <Button kind="bad" onClick={remove}>
            Remove it
          </Button>
          <Button kind="line" onClick={() => setAsking(false)}>
            Keep it
          </Button>
        </>
      ) : (
        <Button icon="trash" label={`Remove the key of ${name}`} onClick={() => setAsking(true)} />
      )}
    </li>
  )
}

function KeyForm({ onMade }) {
  const { act } = useApp()
  const [{ name, right }, setKey] = useState(NEW_KEY)
  const make = async e => {
    e.preventDefault()
    const made = await act(() => post('/keys', { name, right }))
    if (made) {
      onMade(made)
    }
  }
  return (
    <form onSubmit={make}>
      <Group help={RIGHTS[right].help} title="A new key">
        <Field label="Name">
          <Input
            autoComplete="off"
            maxLength={40}
            onChange={e => setKey({ right, name: e.target.value })}
            placeholder="for example Desktop"
            type="text"
            value={name}
          />
        </Field>
        <Field label="It can">
          <select onChange={e => setKey({ name, right: e.target.value })} value={right}>
            {Object.entries(RIGHTS).map(([key, { choice }]) => (
              <option key={key} value={key}>
                {choice}
              </option>
            ))}
          </select>
        </Field>
        <button className="row" type="submit">
          <span>Make a key</span>
          <Icon name="plus" size={16} />
        </button>
      </Group>
    </form>
  )
}

function MadeKey({ made, onDone }) {
  const box = useRef(null)
  useEffect(() => box.current.querySelector('button').focus(), [])
  return (
    <div ref={box}>
      <Group
        help="Copy it now into your program. You see it only this one time. Keep it as you keep a password."
        title={`The key of ${made.name}`}
      >
        <TextToCopy text={made.key}>
          <Button kind="line" onClick={onDone}>
            Done
          </Button>
        </TextToCopy>
      </Group>
    </div>
  )
}

const WhereItWorks = () =>
  door.home ? (
    <>
      <p className="help">A program uses the address {door.home}/api. The file docs/keys.md shows how.</p>
      <p className="help">An AI over MCP uses the address {door.home}/mcp. The file docs/mcp.md shows how.</p>
    </>
  ) : (
    <>
      <p className="help">A key does not work at the address of {door.name}.</p>
      <p className="help">It works at the small server of the calendar. The file docs/keys.md shows how.</p>
    </>
  )

export function Programs() {
  const { act } = useApp()
  const [made, setMade] = useState(null)
  const programs = useAnswer(() => get('/keys'))?.keys
  const remove = ({ id, name }) => act(() => post(`/keys/${id}/remove`), `${name} cannot come in any more`)
  return (
    <>
      <section className="group">
        <h3>Programs with a key</h3>
        <ul className="set">
          {programs?.map(program => (
            <Program key={program.id} onRemove={() => remove(program)} program={program} />
          ))}
          {programs?.length === 0 && <li>No program has a key.</li>}
        </ul>
        <WhereItWorks />
      </section>
      {made ? <MadeKey made={made} onDone={() => setMade(null)} /> : <KeyForm onMade={setMade} />}
    </>
  )
}
