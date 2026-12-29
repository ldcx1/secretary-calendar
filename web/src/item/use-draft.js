import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../app/context.js'
import { newId } from '../door.js'
import { usualLength } from '../time.js'
import { useNewSubtask } from './use-new-subtask.js'
import { useTitle } from './use-title.js'
import { valuesOfNew, valuesOfStored, valuesOfWords } from './values.js'

const hasDetails = row => !!(row.note || row.checklist?.length || row.children?.length || row.work)
// A day that you chose and took back again is no change.
const hasOther = (values, before) =>
  Object.entries(values).some(([name, value]) => JSON.stringify(value) !== JSON.stringify(before[name]))

export function useDraft({ id, draft: wanted = {}, block, loaded, unsaved }) {
  const { start, now } = useApp()
  const today = now.slice(0, 10)
  const isNew = !id

  const [row, setRow] = useState(loaded)
  const [chosen, setChosen] = useState(unsaved?.chosen || {})
  const [idOfNew] = useState(() => unsaved?.idOfNew || newId())
  const [timesAsked, setTimesAsked] = useState(0)
  const [showsMore, setShowsMore] = useState(unsaved?.showsMore || hasDetails(loaded))
  const newSubtask = useNewSubtask({ id, setRow, unsaved: unsaved?.newSubtask })
  const timeField = useRef(null)
  const title = useTitle({ isNew, stored: block?.title || loaded.title, unsaved: unsaved?.title })

  const before = useMemo(() => (isNew ? valuesOfNew(wanted, today) : valuesOfStored(loaded, block)), [])
  const values = { ...before, ...valuesOfWords(title.read), ...chosen }
  const isSpecial = values.kind === 'special'
  if (isSpecial && !values.special) {
    values.special = { type: isNew ? 'birthday' : 'countdown' }
  }

  const change = more => setChosen(current => ({ ...current, ...more }))

  // The field opens its lists when it gets the focus, but only when it is drawn as a question.
  useEffect(() => {
    if (timesAsked) {
      timeField.current.focus()
    }
  }, [timesAsked])

  return {
    id,
    isNew,
    idOfNew,
    row,
    setRow,
    state: block?.state || row.state,
    title,
    before,
    values,
    change,
    // A day or a time that you choose is an answer to "What time?".
    answer: more => {
      change(more)
      setTimesAsked(0)
    },
    isAsking: timesAsked > 0,
    askForTime: () => setTimesAsked(count => count + 1),
    timeField,
    isSpecial,
    specialDay: values.day || today,
    minutes: values.minutes || usualLength(start.settings, values.list_id),
    hasNoTime: values.noTime && !values.time,
    isChanged: hasOther(chosen, before) || title.isChanged || newSubtask.isWritten,
    showsMore,
    showMore: () => setShowsMore(true),
    newSubtask,
    toKeep: more => ({
      chosen: { ...chosen, ...more },
      title: title.toKeep,
      newSubtask: newSubtask.toKeep,
      idOfNew,
      row,
      showsMore,
    }),
  }
}
