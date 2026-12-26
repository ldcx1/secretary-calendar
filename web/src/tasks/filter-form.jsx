import { useState } from 'react'
import { useApp } from '../app/context.js'
import { Button } from '../ui/button.jsx'
import { Field, Group } from '../ui/field.jsx'
import { EditDialog } from './edit-dialog.jsx'
import { PRIORITIES, PRIORITY_NAMES } from './priorities.js'

const DAYS = [
  ['', 'Any day'],
  ['today', 'Today and late'],
  ['tomorrow', 'Tomorrow'],
  ['week', 'Next 7 days'],
  ['overdue', 'Late'],
  ['dated', 'With a day'],
  ['none', 'Without a day'],
]

// What is not chosen has no key: the page knows a filter by its JSON.
const withValue = (query, key, value) => {
  const next = { ...query, [key]: value }
  if (!value?.length) {
    delete next[key]
  }
  return next
}

export function FilterForm({ id, name, query: savedQuery = {} }) {
  const { close, setQuery: showTasks, start } = useApp()
  const [query, setQuery] = useState(savedQuery)
  const turn = (key, value) =>
    setQuery(current => {
      const chosen = current[key] || []
      const isChosen = chosen.includes(value)
      return withValue(current, key, isChosen ? chosen.filter(other => other !== value) : [...chosen, value])
    })
  const onlyLook = () => {
    close()
    showTasks(query)
  }
  const priorities = PRIORITIES.map(priority => [priority, PRIORITY_NAMES[priority]])
  const lists = start.lists.map(list => [list.id, list.name])
  const tags = start.tags.map(tag => [tag, `#${tag}`])
  return (
    <EditDialog
      buttons={
        <Button kind="line" onClick={onlyLook}>
          Only look
        </Button>
      }
      id={id}
      name={name}
      queryAfterSave={filter => filter.query}
      table="filter"
      values={{ query }}
    >
      <Group>
        <Field label="When">
          <select
            onChange={event => setQuery(current => withValue(current, 'when', event.target.value))}
            value={query.when || ''}
          >
            {DAYS.map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </Field>
        <Chips chosen={query.priority} label="Priority" onTurn={key => turn('priority', key)} options={priorities} />
        <Chips chosen={query.lists} label="Lists" onTurn={key => turn('lists', key)} options={lists} />
        {tags.length > 0 && <Chips chosen={query.tags} label="Tags" onTurn={key => turn('tags', key)} options={tags} />}
      </Group>
    </EditDialog>
  )
}

const Chips = ({ chosen = [], label, onTurn, options }) => (
  <div className="field chips">
    <span>{label}</span>
    <span className="with">
      {options.map(([key, text]) => (
        <button
          aria-pressed={chosen.includes(key)}
          className="chip"
          key={key}
          onClick={() => onTurn(key)}
          type="button"
        >
          {text}
        </button>
      ))}
    </span>
  </div>
)
