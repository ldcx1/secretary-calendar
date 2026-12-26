import { useEffect, useRef, useState } from 'react'
import { useCloseThis } from '../app/close-this.js'
import { useApp } from '../app/context.js'
import { useKeptWords, useLeave } from '../app/unsaved.jsx'
import { CardOfTask } from '../boards/task.jsx'
import { get } from '../door.js'
import { OneMoment } from '../ui/one-moment.jsx'
import { Popover } from '../ui/window.jsx'
import { Foot } from './foot.jsx'
import { Head, Kind, PartOf } from './head.jsx'
import { MoreFields } from './more-fields.jsx'
import { Properties } from './properties.jsx'
import { Details, SpecialTime } from './special-fields.jsx'
import { useActions } from './use-actions.js'
import { useBlocksOfDay } from './use-blocks-of-day.js'
import { useDraft } from './use-draft.js'
import { useSave } from './use-save.js'
import { When } from './when.jsx'

export function ItemForm(opened) {
  const { say } = useApp()
  const closeThis = useCloseThis()
  const { id, day, unsaved } = opened
  const [row, setRow] = useState(unsaved?.row || (id ? null : {}))
  useEffect(() => {
    if (row) {
      return
    }
    get(`/item/${id}`, { day })
      .then(setRow)
      .catch(error => {
        say(error.message, { isError: true })
        closeThis()
      })
  }, [])
  return row ? <Form loaded={row} opened={opened} /> : <OneMoment />
}

function Form({ loaded, opened }) {
  const { narrow } = useApp()
  const formElement = useRef(null)
  const draft = useDraft({ ...opened, loaded })
  const blocks = useBlocksOfDay(draft)
  const { save, saveThen, writeTitle } = useSave(draft, opened, formElement)
  const actions = useActions(draft, opened, saveThen)
  const { isNew, isSpecial, row } = draft

  const { leave, question } = useLeave(draft.isChanged)
  useKeptWords(draft.isChanged, { ...opened, unsaved: draft.toKeep() })

  const saveWithControlEnter = event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      save()
    }
  }
  const submit = event => {
    event.preventDefault()
    save()
  }

  return (
    <Popover at={opened.at} label={isNew ? 'New task' : row.title} narrow={narrow} onClose={leave}>
      <form className="card item" onKeyDown={saveWithControlEnter} onSubmit={submit} ref={formElement}>
        <Head draft={draft} onLeave={leave} onState={actions.changeState} onWrite={writeTitle} save={save} />
        <div className="in">
          {row.parent && <PartOf onOpen={() => actions.openItem(row.parent_id)}>{row.parent}</PartOf>}
          <Kind draft={draft} />
          {isSpecial ? <SpecialTime draft={draft} /> : <When blocks={blocks} draft={draft} save={save} />}
          {isSpecial && <Details draft={draft} />}
          {!isNew && row.work && <CardOfTask work={row.work} />}
          <Properties draft={draft} />
          {!isSpecial && draft.showsMore && <MoreFields draft={draft} onOpen={actions.openItem} />}
        </div>
        <Foot actions={actions} draft={draft} question={question} />
      </form>
    </Popover>
  )
}
