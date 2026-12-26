import { useState } from 'react'
import { useApp } from '../app/context.js'
import { put } from '../door.js'
import { TimeField } from '../picker/time-field.jsx'
import { IN_GOOGLE } from '../settings/google.jsx'
import { Colors } from '../ui/colors.jsx'
import { Field, Group } from '../ui/field.jsx'
import { EditDialog } from './edit-dialog.jsx'

const LONGEST_TASK = 480 // minutes

// The usual length of a list is a setting, not a field of the list.
const useUsualLength = id => {
  const { act, start } = useApp()
  const lengths = start.settings.lengths || {}
  const stored = lengths[id] || null
  const [minutes, setMinutes] = useState(stored)
  const save = async list => {
    if (minutes === stored) {
      return
    }
    const { [list.id]: _, ...others } = lengths
    await act(() => put('/settings', { lengths: minutes ? { ...others, [list.id]: minutes } : others }))
  }
  return { minutes, setMinutes, save }
}

const googleHint = (copy, value) => {
  if (!copy.on) {
    return 'It counts when the copy is on.'
  }
  return value === 'busy' ? 'The time without the title.' : null
}

export function ListForm({ id, name, color = 'blue', folder_id = null, agent = 'propose', google, archived = 0 }) {
  const { settings } = useApp().start
  const copy = settings.google
  const [values, setValues] = useState({
    color,
    folder_id,
    agent,
    google: google || (id ? 'all' : copy.new),
    archived: !!archived,
  })
  const usualLength = useUsualLength(id)
  const change = more => setValues({ ...values, ...more })
  const afterSave = async list => {
    await usualLength.save(list)
    return { lists: [list.id] }
  }
  return (
    <EditDialog
      colors={<Colors onChange={chosen => change({ color: chosen })} value={values.color} />}
      id={id}
      name={name}
      queryAfterSave={afterSave}
      table="list"
      values={values}
    >
      <Group>
        <FolderField onChange={folder => change({ folder_id: folder })} value={values.folder_id} />
        <TimeField
          kind="length"
          label="Usual length of a task"
          max={LONGEST_TASK}
          openAt={settings.length}
          onChange={usualLength.setMinutes}
          value={usualLength.minutes}
        />
        <Field
          hint={values.agent === 'write' ? 'Without a question. You can undo each change.' : null}
          label="Agents may"
        >
          <select onChange={event => change({ agent: event.target.value })} value={values.agent}>
            <option value="propose">only propose</option>
            <option value="write">write</option>
          </select>
        </Field>
        <Field hint={googleHint(copy, values.google)} label="In the Google copy">
          <select onChange={event => change({ google: event.target.value })} value={values.google}>
            {IN_GOOGLE.map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
        </Field>
        {id && id !== 'inbox' && (
          <StateField onChange={isArchived => change({ archived: isArchived })} value={values.archived} />
        )}
      </Group>
    </EditDialog>
  )
}

function FolderField({ value, onChange }) {
  const { folders } = useApp().start
  return (
    <Field label="Folder">
      <select onChange={event => onChange(event.target.value || null)} value={value || ''}>
        <option value="">No folder</option>
        {folders.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </Field>
  )
}

const StateField = ({ value, onChange }) => (
  <Field label="State">
    <select onChange={event => onChange(event.target.value === '1')} value={value ? '1' : '0'}>
      <option value="0">In use</option>
      <option value="1">Closed: hidden, the tasks stay</option>
    </select>
  </Field>
)
