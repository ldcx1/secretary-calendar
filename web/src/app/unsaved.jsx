// What you wrote is not lost. A window asks before it closes, and its words stay in the browser until they are saved or
// thrown away. After a new load the window opens again with them.
import { useEffect, useState } from 'react'
import { door } from '../door.js'
import { Button } from '../ui/button.jsx'
import { useApp } from './context.js'

const NAME = 'unsaved'
const KEPT_FOR = 3 * 24 * 60 * 60 * 1000
const TIME_TO_ANSWER = 200 // milliseconds

let kept = null // the window whose words this page keeps: {open, isSent}

const keepInBrowser = (folder, open, isSent = false) => {
  kept = { open, isSent }
  door.storage.set(NAME, { folder, at: Date.now(), open })
}

const forgetWhat = isIt => {
  if (kept && isIt(kept)) {
    kept = null
    door.storage.set(NAME, null)
  }
}

export const areWordsKept = () => !!door.storage.get(NAME)

export const forgetInBrowser = () => forgetWhat(({ isSent }) => !isSent)

// The words of a window that is closed and not saved yet. The answer says when they can go: forgetSent().
export const keepSent = (folder, open) => keepInBrowser(folder, open, true)
export const forgetSent = open => forgetWhat(it => it.open === open)

// Two calendars can share a browser, so the folder of the data must be the same one.
const takeFromBrowser = folder => {
  const found = door.storage.get(NAME)
  if (found?.folder !== folder) {
    return null
  }
  door.storage.set(NAME, null) // The window keeps it again. If it cannot be drawn any more, the next load is a clean one.
  return Date.now() - found.at < KEPT_FOR ? found.open : null
}

// A second page asks first: the words of a form that is still open in the first one stay there.
export const useWordsOfBefore = ({ folder, say, setOpen }) => {
  useEffect(() => {
    if (!folder) {
      return undefined
    }
    const openAgain = () => {
      const open = takeFromBrowser(folder)
      if (open) {
        setOpen(open)
        say('Not saved yet. You wrote this before.')
      }
    }
    const timer = setTimeout(openAgain, TIME_TO_ANSWER)
    const pages = new BroadcastChannel('secretary-calendar')
    pages.onmessage = ({ data }) => {
      if (data === 'open here') {
        clearTimeout(timer)
      } else if (kept) {
        pages.postMessage('open here')
      }
    }
    pages.postMessage('open where?')
    return () => {
      clearTimeout(timer)
      pages.close()
    }
  }, [folder])
}

const LeaveQuestion = ({ onLeave, onStay }) => (
  <>
    <span>Throw away what you wrote?</span>
    <span className="gap" />
    <Button kind="line" onClick={onStay}>
      Go on
    </Button>
    <Button kind="bad" onClick={onLeave}>
      Throw away
    </Button>
  </>
)

// `leave` closes the window, or asks first: then `question` stands in the place of its buttons.
export const useLeave = isChanged => {
  const { close } = useApp()
  const [asks, setAsks] = useState(false)
  const leave = () => {
    if (isChanged && !asks) {
      setAsks(true)
    } else {
      close()
    }
  }
  return { leave, question: asks && <LeaveQuestion onLeave={close} onStay={() => setAsks(false)} /> }
}

// `open` is the window with its words: setOpen(open) brings all of it back.
export const useKeptWords = (isChanged, open) => {
  const { start } = useApp()
  useEffect(() => {
    if (isChanged) {
      keepInBrowser(start.folder, open)
    } else {
      forgetInBrowser()
    }
  }, [isChanged, JSON.stringify(open)])
}
