// What you wrote is never lost: when the server does not take it, the form comes back with it.
import { useEffect, useRef } from 'react'
import { useApp } from '../app/context.js'
import { get, patch, post } from '../door.js'
import { dayShort, timeText } from '../time.js'
import { entryChanges, entryFields, isEmpty, mergeSteps, specialChanges, specialFields, timeFields } from './request.js'

const mustAskForTime = (values, settings) => {
  if (!values.day || values.time || values.noTime) {
    return false
  }
  return values.kind === 'event' || (values.kind === 'task' && settings.ask_time)
}

const whenWords = (start, time) => {
  if (!start) {
    return 'without a day'
  }
  return time ? `${dayShort(start)}, ${timeText(time)}` : dayShort(start)
}

const openedAgain = (opened, draft, answer) => ({ ...opened, unsaved: draft.toKeep(answer) })

const useSend = (draft, opened) => {
  const { closeAndSave } = useApp()
  return (request, message, answer) => closeAndSave(request, message, openedAgain(opened, draft, answer))
}

const useSaveSpecial = (draft, opened) => {
  const { close } = useApp()
  const send = useSend(draft, opened)
  const { id, isNew, row, title, values } = draft

  return () => {
    const name = title.name || (values.special.type === 'payday' ? 'Payday' : '')
    if (!name) {
      title.field.current?.focus()
      return undefined
    }
    const fields = specialFields(name, values, draft.specialDay)
    if (isNew) {
      return send(() => post('/item', { ...fields, new_id: draft.idOfNew }), `Added: ${name}`)
    }
    const changes = specialChanges(row, fields)
    if (isEmpty(changes)) {
      close()
      return true
    }
    return send(() => patch(`/item/${id}`, { set: changes, scope: 'all' }), `Saved: ${name}`)
  }
}

const useSaveEntry = (draft, opened, formElement) => {
  const { start, close, setOpen, where } = useApp()
  const { settings } = start
  const send = useSend(draft, opened)
  const { id, isNew, row, title } = draft
  const repeatedDay = row.rrule ? opened.day : null

  const create = (values, answer) => {
    const when = timeFields(values, settings)
    const parent = opened.draft?.parent_id ? { parent_id: opened.draft.parent_id } : {}
    return send(
      () => post('/item', { ...entryFields(title.name, values), ...when, ...parent, new_id: draft.idOfNew }),
      `Added: ${title.name}, ${whenWords(when.start, values.time)}`,
      answer,
    )
  }

  const withStepsOfOthers = async changes => {
    const stored = await get(`/item/${id}`, { day: repeatedDay })
    const steps = { before: draft.before.checklist, wanted: changes.checklist, stored: stored.checklist || [] }
    return { ...changes, checklist: mergeSteps(steps) }
  }

  const update = (changes, scope, answer) => {
    const request = async () => {
      const set = changes.checklist ? await withStepsOfOthers(changes) : changes
      return patch(`/item/${id}`, { set, key: repeatedDay, scope })
    }
    return send(request, `Saved: ${title.name}`, answer)
  }

  const askWhichDays = (changes, answer) =>
    setOpen({
      is: 'scope',
      at: where(formElement.current),
      title: title.name,
      noOne: 'rrule' in changes,
      no: () => setOpen(openedAgain(opened, draft, answer)),
      yes: scope => update(changes, scope, answer),
    })

  return (answer, scope) => {
    const values = { ...draft.values, ...answer }
    if (!title.name) {
      title.field.current?.focus()
      return undefined
    }
    if (mustAskForTime(values, settings)) {
      draft.askForTime()
      return undefined
    }
    if (isNew) {
      return create(values, answer)
    }
    const changes = entryChanges({ ...draft.before, title: title.stored }, title.name, values, settings)
    if (isEmpty(changes)) {
      close()
      return true
    }
    const isNewRule = 'rrule' in changes
    if (!repeatedDay || (scope && !isNewRule)) {
      return update(changes, scope || 'one', answer)
    }
    const { rrule: _, ...withoutRule } = changes
    if (isEmpty(withoutRule)) {
      return update(changes, 'all', answer)
    }
    askWhichDays(changes, answer)
    return undefined
  }
}

export function useSave(draft, opened, formElement) {
  const { close, say } = useApp()
  const { row, title } = draft
  const waiting = useRef(null)
  const saveSpecial = useSaveSpecial(draft, opened)
  const saveEntry = useSaveEntry(draft, opened, formElement)

  // `answer` are the values of the button that saves: "No time" also says that the entry has none.
  const save = async (answer = {}, scope) => {
    const { newSubtask, values } = draft
    if (newSubtask.isWritten && !(await newSubtask.add(values.list_id))) {
      return undefined
    }
    // A quick hand is faster than the answer of the server: the words are read first, then the form is saved.
    if (title.isUnread) {
      waiting.current = { answer, scope }
      title.readNow().catch(error => {
        waiting.current = null
        say(error.message, { isError: true })
      })
      return undefined
    }
    return draft.isSpecial ? saveSpecial() : saveEntry(answer, scope)
  }
  useEffect(() => {
    if (waiting.current && title.isRead) {
      const { answer, scope } = waiting.current
      waiting.current = null
      save(answer, scope)
    }
  }, [title.read])

  const saveThen = action => async () => {
    const hasNothingToSave = !draft.isChanged || (draft.isNew && !title.text.trim())
    if (hasNothingToSave) {
      close()
      action()
    } else if (await save({}, row.rrule && opened.day ? 'one' : undefined)) {
      action() // The form is closed since the save began: another one can be open.
    }
  }

  return {
    save,
    saveThen,
    writeTitle: text => {
      waiting.current = null
      title.setText(text)
    },
  }
}
