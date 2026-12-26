// The program around the calendar keeps the talk. In Hermes it is a normal session, so the agent has all its tools. The
// page sends the question and shows the answer. steps.js says which states there are.
import { useEffect, useRef, useState } from 'react'
import { agentName, hostAtStart } from '../agent-name.js'
import { useApp } from '../app/context.js'
import { door, newId, post, put } from '../door.js'
import { dayShort, timeText } from '../time.js'
import { useRepeat } from '../ui/repeat.js'
import {
  asHostHasIt,
  asked,
  away,
  deletedThere,
  EVENTS,
  FRESH,
  heard,
  notDeleted,
  notOpened,
  notSent,
  slow,
  withNote,
} from './steps.js'
import { isGone } from './words.js'

const LOOK_EACH = 3000
const LOOK_AFTER = 6000 // no event for so long: perhaps one was lost. Without events, the page looks each time.
const SLOW_AFTER = 25000

const useOpenTalk = ({ about, key, proposal }) => {
  const { load } = useApp()
  const [talk, setTalk] = useState(FRESH)
  // Events and timers come between two renders. They need the row of this moment.
  const latest = useRef({ row: null, heardAt: null, isLooking: false, isSending: false, sent: null }).current

  const keepRow = row => {
    latest.row = row
    setTalk(before => ({ ...before, row }))
  }
  const read = async () => {
    const found = await door.talk.read(latest.row.agent, latest.row.session)
    setTalk(before => asHostHasIt(before, found))
  }
  const open = async () => {
    keepRow(await put('/talk', { about, key: key || null, ...(proposal ? { proposal } : {}) }))
    load()
    if (!latest.row.session) {
      setTalk(before => ({ ...before, step: 'waits' }))
      return
    }
    try {
      await read()
    } catch (error) {
      if (!isGone(error)) {
        setTalk(away)
        return
      }
      keepRow(await put('/talk', { about, session: null }))
      setTalk(deletedThere)
    }
  }
  useEffect(() => {
    open().catch(error => setTalk(before => notOpened(before, error.message)))
  }, [])
  return { about, talk, setTalk, latest, keepRow, read }
}

const useEvents = ({ setTalk, latest, read }) => {
  const { load } = useApp()
  const hear = ({ type, session_id, payload }) => {
    if (!latest.row?.session || session_id !== latest.row.session) {
      return
    }
    latest.heardAt = Date.now()
    setTalk(heard)
    if (EVENTS[type]) {
      setTalk(before => EVENTS[type](before, payload || {}))
    }
    if (type === 'tool.complete' || type === 'message.complete') {
      load()
    }
    if (type === 'message.complete') {
      read().catch(() => setTalk(away))
    }
  }
  useEffect(() => door.talk.on?.(hear), [])
}

// An answer can be late, and an event can be lost when the connection breaks. Then look again.
const useLookAgain = ({ talk, setTalk, latest, read }) => {
  const { load } = useApp()
  const lookAgain = async () => {
    latest.isLooking = true
    try {
      await read()
      load()
    } catch {
      setTalk(away)
    }
    latest.isLooking = false
  }
  const lookWhenQuiet = () => {
    const quiet = Date.now() - latest.heardAt
    if (quiet > SLOW_AFTER) {
      setTalk(slow)
    }
    // While the question is on its way, the host does not have it yet.
    if ((quiet > LOOK_AFTER || !door.talk.on) && !latest.isLooking && !latest.isSending && latest.row?.session) {
      lookAgain()
    }
  }
  const works = talk.step === 'works'
  useEffect(() => {
    if (works) {
      latest.heardAt ??= Date.now()
    }
  }, [works])
  useRepeat(works, LOOK_EACH, lookWhenQuiet)
}

const withoutCalendar = agent =>
  `The agent “${agentName(agent)}” does not have the calendar. Install the plugin for it too. ` +
  'Or choose another secretary in the settings, at “Agents”.'

const useSend = ({ about, talk, setTalk, latest, keepRow }, draft) => {
  const { secretary, now } = useApp()
  // The session starts with the first question. Hermes keeps no empty one.
  const startSession = async () => {
    // Hermes gives back the old session when it knows the title, and two tasks can have the same name.
    const title = `${latest.row.title.slice(0, 60)} (${dayShort(now)}, ${timeText(now)}, ${newId().slice(0, 4)})`
    const session = await door.talk.create(secretary, title)
    keepRow(await put('/talk', { about, agent: secretary, session }))
  }
  const bring = async (question, lost) => {
    if (lost) {
      await door.talk.settle(latest.row.agent, latest.row.session, lost)
    }
    if (!latest.row.session) {
      await startSession()
    }
    return door.talk.send(latest.row.agent, latest.row.session, question)
  }
  return async (words, lost) => {
    const question = words.trim()
    if (!question || talk.step !== 'waits') {
      return
    }
    const giveBack = why => {
      const isInField = draft.giveBack(question)
      setTalk(before => notSent(before, question, why, isInField))
    }
    latest.heardAt = Date.now()
    setTalk(before => asked(before, question))
    draft.takeOut(question)
    latest.isSending = true
    try {
      if (!latest.row.session && !(await door.talk.can(secretary))) {
        giveBack(withoutCalendar(secretary))
        return
      }
      latest.sent = bring(question, lost)
      await latest.sent
    } catch (error) {
      const reason = (error.message || `${hostAtStart()} does not answer`).replace(/\.$/, '')
      giveBack(`Your question was not sent: ${reason}. It is still here.`)
    } finally {
      latest.isSending = false
    }
  }
}

const dropThere = async ({ agent, session }) => {
  try {
    await door.talk.drop(agent, session)
  } catch (error) {
    if (!isGone(error)) {
      throw error
    }
  }
}

export function useSession(subject, draft) {
  const { endTalk } = useApp()
  const session = useOpenTalk(subject)
  useEvents(session)
  useLookAgain(session)
  const send = useSend(session, draft)
  const { talk, setTalk, latest } = session

  const stop = async () => {
    setTalk(before => ({ ...before, stopped: true }))
    // The host cannot stop a question that is still on its way.
    const sent = await latest.sent?.catch(() => null)
    door.talk.stop(latest.row.agent, latest.row.session, sent).catch(() => {})
  }
  const remove = async () => {
    try {
      if (latest.row?.session) {
        await dropThere(latest.row)
      }
      await post('/talk/drop', { about: subject.about })
      draft.write('')
      endTalk()
    } catch (error) {
      setTalk(before => notDeleted(before, error.message))
    }
  }
  return {
    talk,
    send,
    stop,
    remove,
    setDeleting: deleting => setTalk(before => ({ ...before, deleting })),
    note: text => setTalk(before => withNote(before, text)),
    openThere: () => door.talk.open(latest.row.agent, latest.row.session),
  }
}
