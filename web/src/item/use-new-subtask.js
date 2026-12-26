import { useState } from 'react'
import { useApp } from '../app/context.js'
import { newId, post } from '../door.js'

const EMPTY = { title: '' }

// A subtask is saved at once, with Enter or with the button of the form.
export function useNewSubtask({ id, setRow, unsaved }) {
  const { load, say } = useApp()
  const [subtask, setSubtask] = useState(unsaved || EMPTY)

  const add = async list_id => {
    const written = { new_id: newId(), ...subtask }
    setSubtask(EMPTY)
    try {
      const { item } = await post('/item', { ...written, parent_id: id, list_id })
      const child = { id: item.id, title: item.title, state: 'open', start: null }
      setRow(current => ({ ...current, children: [...current.children, child] }))
      load()
      return true
    } catch (error) {
      setSubtask(current => (current.title ? current : written))
      say(`Not saved: ${written.title}. ${error.message}`, { isError: true })
      return false
    }
  }

  return {
    title: subtask.title,
    write: title => setSubtask({ ...subtask, title }),
    isWritten: !!subtask.title.trim(),
    add,
    toKeep: subtask,
  }
}
