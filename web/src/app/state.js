import { useEffect, useState } from 'react'
import { door } from '../door.js'
import { setClock, setToday } from '../time.js'
import { draftFor } from '../tasks/queries.js'
import { useArranging } from '../places/arranging.js'
import { useStored } from '../ui/stored.js'
import { useAgents } from './agents.js'
import { blockActions } from './blocks.js'
import { useCalendarData } from './calendar-data.js'
import { useChanges } from './changes.js'
import { useMessages } from './messages.jsx'
import { useOpenWindow } from './open-window.js'
import { useKeyboardHeight, usePageSize } from './page-size.js'
import { useShownDays } from './shown-days.js'
import { useSidePanel } from './side-panel.js'
import { useWordsOfBefore } from './unsaved.jsx'
import { showsManyDays } from './views.js'

export const useAppState = page => {
  const [look, setLook] = useStored(door.storage, 'look', 'site')
  const [tab, setTab] = useState('calendar')
  const [storedView, storeView] = useStored(door.storage, 'view', null)
  const [picked, setPicked] = useState(new Map())
  const [isChoosing, setChoosing] = useState(false)
  const [query, setQuery] = useState({ when: 'today' })

  const size = usePageSize(page)
  useKeyboardHeight(page)
  const view = storedView || (size.narrow ? 'day' : 'week')

  const messages = useMessages()
  const calendar = useCalendarData(messages.say)
  const shownDays = useShownDays({ ...calendar, view, setView: storeView, settings: calendar.start?.settings })
  const changes = useChanges({ ...messages, load: calendar.load })
  const agents = useAgents(calendar)
  const windows = useOpenWindow({ page, act: changes.act, folder: calendar.start?.folder })
  const { setOpen, where } = windows
  const panel = useSidePanel({ wide: size.wide, proposals: calendar.proposals, setTab, setOpen, setPicked })
  const mode = useArranging({
    ...calendar,
    ...shownDays,
    act: changes.act,
    view,
    setTab,
    setOpen,
    setPicked,
  })
  const blocks = blockActions({ act: changes.act, setOpen, setPicked, where, work: agents.work })

  useWordsOfBefore({ folder: calendar.start?.folder, say: messages.say, setOpen })

  // An old message does not lie over the buttons of a card that opens. Ctrl Z still takes the change back.
  useEffect(() => {
    if (windows.open) {
      messages.removeOldMessages()
    }
  }, [windows.open])

  useEffect(() => {
    if (!picked.size) {
      setChoosing(false)
    }
  }, [picked])

  const goDay = day => {
    if (showsManyDays(view)) {
      shownDays.setView('day')
    }
    shownDays.setDay(day)
    setTab('calendar')
  }
  const search = () => {
    setQuery({ text: '' })
    setTab('tasks')
  }

  const newTaskOfPage = element => {
    const today = calendar.now.slice(0, 10)
    const day = tab === 'calendar' ? calendar.day : today
    windows.newTask(tab === 'tasks' ? draftFor(query, calendar.start.lists, today) : { day }, element)
  }

  // time.js writes the hours and the days for the whole page.
  setClock(calendar.start?.settings.clock)
  setToday(calendar.now?.slice(0, 10))

  return {
    root: page,
    look,
    setLook,
    tab,
    setTab,
    view,
    picked,
    setPicked,
    isChoosing,
    setChoosing,
    query,
    setQuery,
    goDay,
    search,
    newTaskOfPage,
    ...size,
    ...messages,
    ...calendar,
    ...shownDays,
    ...changes,
    ...agents,
    ...windows,
    ...panel,
    ...mode,
    ...blocks,
  }
}
