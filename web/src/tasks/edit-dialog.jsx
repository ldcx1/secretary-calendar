import { useState } from 'react'
import { useCloseThis } from '../app/close-this.js'
import { useApp } from '../app/context.js'
import { useLeave } from '../app/unsaved.jsx'
import { newId, post, put } from '../door.js'
import { Button } from '../ui/button.jsx'
import { isEnter } from '../ui/enter.js'
import { Input } from '../ui/input.jsx'
import { Dialog } from '../ui/window.jsx'

export function EditDialog({ table, id, name: savedName = '', values, queryAfterSave, colors, buttons, children }) {
  const { act, close, setQuery } = useApp()
  const closeThis = useCloseThis()
  const [name, setName] = useState(savedName)
  const [idOfNew] = useState(newId)
  const written = JSON.stringify({ name, ...values })
  const [first] = useState(written)
  const { leave, question } = useLeave(written !== first)
  const canRemove = id && id !== 'inbox'

  const save = async () => {
    const row = { ...(id ? { id } : { new_id: idOfNew }), name, ...values }
    const answer = await act(() => put(`/simple/${table}`, row), `Saved: ${name}`)
    if (!answer) {
      return
    }
    const query = await queryAfterSave?.(answer.row)
    closeThis()
    if (query) {
      setQuery(query)
    }
  }
  const remove = () => {
    const more = table === 'list' ? '. Its tasks are in the bin' : ''
    act(() => post(`/simple/${table}/remove`, { id }), `Removed: ${savedName}${more}`)
    close()
    setQuery({ when: 'today' })
  }
  const foot = (
    <>
      {canRemove && (
        <Button icon="trash" kind="line" onClick={remove}>
          Remove
        </Button>
      )}
      <span className="gap" />
      {buttons}
      <Button disabled={!name.trim()} kind="main" onClick={save}>
        Save
      </Button>
    </>
  )
  return (
    <Dialog foot={question || foot} onClose={leave} title={`${id ? 'Change the' : 'New'} ${table}`}>
      <div className="named">
        {colors}
        <Input
          aria-label="Name"
          data-first={id ? undefined : ''}
          maxLength={80}
          onChange={event => setName(event.target.value)}
          onKeyDown={event => isEnter(event) && name.trim() && save()}
          placeholder="Name"
          value={name}
        />
      </div>
      {children}
    </Dialog>
  )
}
